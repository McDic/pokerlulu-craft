//! All-in pot equity for Pokerlulu Craft.
//!
//! Pokercraft Local (the `pokercraft-core` crate, vendored as a git submodule) evaluates hands
//! and holds a precomputed heads-up preflop equity table. This crate adds the one thing a ring
//! game needs on top: equity *per pot*.
//!
//! When three players are all in for different amounts there is a main pot and side pots, each
//! contested by a different set of players. A player's expected share of each pot depends on who
//! is eligible for that pot, but every pot is decided by the same runout, and every hand that was
//! shown is out of the deck for all of them. So each remaining board is enumerated once, with all
//! known hands removed, every live hand is ranked once on it, and every pot is split among the
//! best hands eligible for it. Asking for each pot's equity separately would put the cards of
//! players outside that pot back in the deck.

use pokercraft_core::{Card, CardSet, HandStrength};
use wasm_bindgen::prelude::*;

// Linked in for its JS bindings: `HUPreflopEquityCache` answers heads-up preflop spots instantly.
pub use pokercraft_core::equity::HUPreflopEquityCache;

/// The most hands a spot can hold: 23 hands and a full board use 51 of the 52 cards.
const MAX_HANDS: usize = 23;

/// Calls `visit` with every board made by adding `k` of `cards[start..]` to the bit mask `chosen`.
fn for_each_board(cards: &[u64], start: usize, k: usize, chosen: u64, visit: &mut impl FnMut(u64)) {
    if k == 0 {
        return visit(chosen);
    }
    for i in start..cards.len() {
        if cards.len() - i < k {
            break;
        }
        for_each_board(cards, i + 1, k - 1, chosen | cards[i], visit);
    }
}

/// For each pot, each player's expected share of it (0 to 1), over every possible runout.
///
/// `hands[i]` is player `i`'s hole cards, `board` the community cards dealt so far (0 to 5), and
/// `pots[p]` the indices of the players eligible for pot `p`, each named once. `result[p][i]` is
/// player `i`'s expected share of pot `p`; ties split a pot equally; a player not eligible for a
/// pot gets 0.
///
/// Hands are ranked with Pokercraft Local's bit-mask evaluator (`HandStrength`), which only
/// orders hands, and that is all a pot needs.
pub fn pot_shares(
    hands: &[(Card, Card)],
    board: &[Card],
    pots: &[Vec<usize>],
) -> Result<Vec<Vec<f64>>, String> {
    if board.len() > 5 {
        return Err(format!("{} board cards; at most 5", board.len()));
    }
    if hands.len() > MAX_HANDS {
        return Err(format!("{} hands; at most {MAX_HANDS}", hands.len()));
    }
    for pot in pots {
        if pot.is_empty() {
            return Err("a pot with no eligible player".to_string());
        }
        if let Some(&i) = pot.iter().find(|&&i| i >= hands.len()) {
            return Err(format!("pot names player {i}, but there are {} hands", hands.len()));
        }
        // A player listed twice would be counted as two winners of a tie.
        if let Some((_, &i)) = pot.iter().enumerate().find(|&(j, i)| pot[..j].contains(i)) {
            return Err(format!("pot names player {i} twice"));
        }
    }
    let known: Vec<Card> = hands.iter().flat_map(|&(a, b)| [a, b]).chain(board.iter().copied()).collect();
    for (i, card) in known.iter().enumerate() {
        if known[..i].contains(card) {
            return Err(format!("card {card} appears twice"));
        }
    }
    let dealt = CardSet::from_cards(board).bits();
    let holes: Vec<u64> = hands.iter().map(|(a, b)| a.bit() | b.bit()).collect();
    let used = CardSet::from_cards(&known).bits();
    let deck: Vec<u64> = Card::all().iter().map(Card::bit).filter(|bit| used & bit == 0).collect();

    // `split[(p * n + i) * n + k]`: boards on which player `i` won pot `p` with `k` others tied.
    // Counting boards, rather than adding up fractions, keeps the result exact until the end.
    let n = hands.len();
    let mut split = vec![0u64; pots.len() * n * n];
    let mut boards: u64 = 0;
    for_each_board(&deck, 0, 5 - board.len(), dealt, &mut |runout| {
        let mut strength = [0u32; MAX_HANDS];
        for (s, &hole) in strength.iter_mut().zip(&holes) {
            *s = HandStrength::evaluate(CardSet::from_bits(runout | hole)).raw();
        }
        for (p, pot) in pots.iter().enumerate() {
            let best = pot.iter().map(|&i| strength[i]).max().unwrap_or_default();
            let winners = pot.iter().filter(|&&i| strength[i] == best).count();
            for &i in pot {
                if strength[i] == best {
                    split[(p * n + i) * n + winners - 1] += 1;
                }
            }
        }
        boards += 1;
    });

    Ok((0..pots.len())
        .map(|p| {
            (0..n)
                .map(|i| {
                    let won: f64 = (0..n).map(|k| split[(p * n + i) * n + k] as f64 / (k + 1) as f64).sum();
                    won / boards as f64
                })
                .collect()
        })
        .collect())
}

fn parse_card(text: &str) -> Result<Card, JsValue> {
    Card::try_from(text).map_err(|e| JsValue::from_str(&format!("card {text:?}: {e}")))
}

/// [`pot_shares`] for JavaScript, with flat arrays across the boundary.
///
/// `cards` holds two cards per player (`["As", "Kd", "Qh", "Qc"]`), `board` the community cards,
/// and the pots are given as `potSizes` (how many players each pot has) and `eligible` (those
/// players' indices, pot after pot). The result is `pots × players` shares, row by row.
#[wasm_bindgen(js_name = potShares)]
pub fn pot_shares_js(
    cards: Vec<String>,
    board: Vec<String>,
    pot_sizes: Vec<u32>,
    eligible: Vec<u32>,
) -> Result<Vec<f64>, JsValue> {
    if cards.len() % 2 != 0 {
        return Err(JsValue::from_str("hole cards must come in pairs"));
    }
    let hands = cards
        .chunks(2)
        .map(|pair| Ok((parse_card(&pair[0])?, parse_card(&pair[1])?)))
        .collect::<Result<Vec<_>, JsValue>>()?;
    let board = board.iter().map(|c| parse_card(c)).collect::<Result<Vec<_>, JsValue>>()?;

    let mut pots = Vec::with_capacity(pot_sizes.len());
    let mut at = 0usize;
    for &size in &pot_sizes {
        // Checked: `usize` is 32 bits on wasm32, where a huge size would wrap `at + size` around
        // to a small number and slip past the bounds check.
        let end = at
            .checked_add(size as usize)
            .filter(|&end| end <= eligible.len())
            .ok_or_else(|| JsValue::from_str("potSizes add up to more than eligible holds"))?;
        pots.push(eligible[at..end].iter().map(|&i| i as usize).collect());
        at = end;
    }

    let shares = pot_shares(&hands, &board, &pots).map_err(|e| JsValue::from_str(&e))?;
    Ok(shares.into_iter().flatten().collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card(s: &str) -> Card {
        Card::try_from(s).unwrap()
    }
    fn hand(a: &str, b: &str) -> (Card, Card) {
        (card(a), card(b))
    }
    fn board(cards: &[&str]) -> Vec<Card> {
        cards.iter().map(|c| card(c)).collect()
    }

    #[test]
    fn a_complete_board_decides_the_pot() {
        let shares = pot_shares(
            &[hand("As", "Ad"), hand("Ks", "Kd")],
            &board(&["2c", "7h", "9d", "Jc", "3s"]),
            &[vec![0, 1]],
        )
        .unwrap();
        assert_eq!(shares, vec![vec![1.0, 0.0]]);
    }

    #[test]
    fn one_card_to_come_counts_outs() {
        // Kings need one of the two remaining kings among 44 river cards.
        let shares = pot_shares(
            &[hand("As", "Ad"), hand("Ks", "Kd")],
            &board(&["2c", "7h", "9d", "Jc"]),
            &[vec![0, 1]],
        )
        .unwrap();
        assert!((shares[0][1] - 2.0 / 44.0).abs() < 1e-12);
        assert!((shares[0][0] + shares[0][1] - 1.0).abs() < 1e-12);
    }

    #[test]
    fn a_chop_splits_the_pot() {
        // Both play the board's straight.
        let shares = pot_shares(
            &[hand("2s", "3d"), hand("2h", "3c")],
            &board(&["Ts", "Jh", "Qd", "Kc", "Ac"]),
            &[vec![0, 1]],
        )
        .unwrap();
        assert_eq!(shares, vec![vec![0.5, 0.5]]);
    }

    #[test]
    fn side_pots_are_settled_on_the_same_runout_with_every_shown_card_dead() {
        // Player 0 (short) is in the main pot only; players 1 and 2 contest both pots. On the
        // turn, player 1 needs a heart for a flush; player 0's two hearts are dead in both pots.
        let hands = [hand("Ah", "Kh"), hand("Qh", "Jh"), hand("9c", "9d")];
        let b = board(&["9s", "4h", "2h", "7c"]);
        let shares = pot_shares(&hands, &b, &[vec![0, 1, 2], vec![1, 2]]).unwrap();
        // 52 - 6 hole cards - 4 board cards = 42 rivers. Hearts left: 13 - Ah Kh Qh Jh 4h 2h = 7.
        // Two of them still lose the side pot to player 2's set of nines: 9h makes quads and 7h
        // pairs the board into a full house. Player 1 wins with the other 5: 5 / 42.
        // (Were player 0's hearts wrongly left in the deck, it would be 7 / 44.)
        assert!((shares[1][1] - 5.0 / 42.0).abs() < 1e-12, "{:?}", shares);
        assert_eq!(shares[1][0], 0.0);
        // Every pot is fully shared out.
        for row in &shares {
            assert!((row.iter().sum::<f64>() - 1.0).abs() < 1e-12);
        }
    }

    #[test]
    fn rejects_duplicate_cards() {
        assert!(pot_shares(&[hand("As", "Ad"), hand("As", "Kd")], &[], &[vec![0, 1]]).is_err());
    }

    #[test]
    fn rejects_a_player_named_twice_in_a_pot() {
        // Counted twice, player 0 would make a three-way tie of a two-player pot.
        let hands = [hand("2c", "3d"), hand("4h", "5c")];
        let royal = board(&["Ts", "Js", "Qs", "Ks", "As"]);
        assert!(pot_shares(&hands, &royal, &[vec![0, 0, 1]]).is_err());
        assert!(pot_shares(&hands, &royal, &[vec![0, 1], vec![1, 1]]).is_err());
    }

    #[test]
    fn rejects_more_hands_than_the_deck_can_deal_a_board_to() {
        let deck = Card::all();
        let hands: Vec<_> = (0..24).map(|p| (deck[2 * p], deck[2 * p + 1])).collect();
        assert!(pot_shares(&hands, &[], &[vec![0, 1]]).is_err());
        assert!(pot_shares(&hands[..23], &deck[46..51], &[vec![0, 1]]).is_ok());
    }

    #[test]
    fn preflop_counts_every_board() {
        // Over all 1,712,304 boards, AsAh wins 1,315,168 and ties 5,499 against 7c6c: the counts
        // Pokercraft Local's own equity test pins.
        let shares = pot_shares(&[hand("As", "Ah"), hand("7c", "6c")], &[], &[vec![0, 1]]).unwrap();
        assert!((shares[0][0] - (1_315_168.0 + 5_499.0 / 2.0) / 1_712_304.0).abs() < 1e-12);
        assert!((shares[0][1] - (391_637.0 + 5_499.0 / 2.0) / 1_712_304.0).abs() < 1e-12);
    }

    #[test]
    fn a_three_way_chop_splits_in_thirds() {
        // All three play the board's royal flush; the side pot is chopped by its two players.
        let shares = pot_shares(
            &[hand("2c", "3d"), hand("4h", "5c"), hand("6d", "7h")],
            &board(&["Ts", "Js", "Qs", "Ks", "As"]),
            &[vec![0, 1, 2], vec![1, 2]],
        )
        .unwrap();
        assert_eq!(shares, vec![vec![1.0 / 3.0; 3], vec![0.0, 0.5, 0.5]]);
    }

    /// The settlement this crate had before the bit-mask evaluator: every runout through
    /// `HandRank::find_best5`, ties split by adding up fractions. Also returns how many times a
    /// pot was tied between two players, and between three or more.
    fn pot_shares_by_hand_rank(
        hands: &[(Card, Card)],
        board: &[Card],
        pots: &[Vec<usize>],
    ) -> (Vec<Vec<f64>>, [u64; 2]) {
        use pokercraft_core::utils::FixedSizedCombinationIterator;
        use pokercraft_core::HandRank;

        let known: Vec<Card> = hands.iter().flat_map(|&(a, b)| [a, b]).chain(board.iter().copied()).collect();
        let deck: Vec<Card> = Card::all().into_iter().filter(|c| !known.contains(c)).collect();
        let mut sums = vec![vec![0.0; hands.len()]; pots.len()];
        let mut boards = 0;
        let mut ties = [0u64; 2];
        let mut settle = |rest: &[Card]| {
            let mut seven = [Card::default(); 7];
            seven[..board.len()].copy_from_slice(board);
            seven[board.len()..5].copy_from_slice(rest);
            let ranks: Vec<_> = hands
                .iter()
                .map(|&(a, b)| {
                    seven[5] = a;
                    seven[6] = b;
                    HandRank::find_best5(&seven).unwrap().1.numerize()
                })
                .collect();
            for (p, pot) in pots.iter().enumerate() {
                let best = pot.iter().map(|&i| ranks[i]).max().unwrap();
                let winners = pot.iter().filter(|&&i| ranks[i] == best).count();
                if winners >= 2 {
                    ties[(winners - 2).min(1)] += 1;
                }
                for &i in pot {
                    if ranks[i] == best {
                        sums[p][i] += 1.0 / winners as f64;
                    }
                }
            }
            boards += 1;
        };
        match 5 - board.len() {
            1 => FixedSizedCombinationIterator::<Card, 1>::new(deck.into_iter()).for_each(|c| settle(&c)),
            2 => FixedSizedCombinationIterator::<Card, 2>::new(deck.into_iter()).for_each(|c| settle(&c)),
            _ => panic!("give a flop or a turn"),
        }
        let shares = sums.into_iter().map(|row| row.into_iter().map(|s| s / boards as f64).collect()).collect();
        (shares, ties)
    }

    /// Hole cards, board and pots, as text and player indices.
    type Spot = (&'static [(&'static str, &'static str)], &'static [&'static str], &'static [&'static [usize]]);

    #[test]
    fn multiway_side_pots_match_the_hand_rank_settlement() {
        let spots: [Spot; 7] = [
            // Two players hold the same ranks: most runouts chop the side pot, many the main pot.
            (&[("As", "Kd"), ("Ah", "Kc"), ("8s", "8d")], &["Qc", "7d", "2s"], &[&[0, 1, 2], &[0, 1]]),
            (
                &[("Ah", "Kh"), ("Qs", "Qd"), ("Jc", "Tc"), ("9s", "9h")],
                &["2h", "7h", "Td"],
                &[&[0, 1, 2, 3], &[1, 2, 3], &[2, 3]],
            ),
            (
                &[("As", "2s"), ("Kd", "Kc"), ("5h", "4h"), ("Jd", "Ts"), ("7c", "7s")],
                &["3s", "6h", "Qs", "9c"],
                &[&[0, 1, 2, 3, 4], &[1, 2, 4], &[2]],
            ),
            (
                &[("Ad", "Ac"), ("Kh", "Qh"), ("Js", "Jh"), ("6c", "5c"), ("Ts", "9s"), ("4d", "4s")],
                &["8h", "7d", "2c"],
                &[&[0, 1, 2, 3, 4, 5], &[1, 2, 3, 4, 5], &[3, 5]],
            ),
            // The tens already hold a full house: only quads or a bigger full house beat it, and the
            // one runout that gives both aces a full house chops between them.
            (&[("Ac", "3d"), ("Ad", "4c"), ("Th", "Tc")], &["Ts", "3c", "3h"], &[&[0, 1, 2], &[0, 1]]),
            // The ace-high hands differ only in their low kicker, which the board outplays on most
            // runouts: three-way chops of the main pot, two-way chops of the side pot.
            (&[("Ac", "4d"), ("Ah", "5c"), ("As", "6h")], &["Ts", "Jh", "Qd"], &[&[0, 1, 2], &[0, 1]]),
            // A double-paired turn: a ten gives the sixes the best full house, while a three makes
            // threes full of tens for everyone, counterfeiting both pocket pairs.
            (&[("5c", "5d"), ("6h", "6d"), ("Ah", "2c")], &["Ts", "Tc", "3h", "3s"], &[&[0, 1, 2], &[0, 1]]),
        ];
        let mut all_ties = [0u64; 2];
        for (hands, board_cards, pots) in spots {
            let hands: Vec<_> = hands.iter().map(|&(a, b)| hand(a, b)).collect();
            let board_cards = board(board_cards);
            let pots: Vec<Vec<usize>> = pots.iter().map(|p| p.to_vec()).collect();
            let fast = pot_shares(&hands, &board_cards, &pots).unwrap();
            let (reference, ties) = pot_shares_by_hand_rank(&hands, &board_cards, &pots);
            let shape = |rows: &[Vec<f64>]| rows.iter().map(Vec::len).collect::<Vec<_>>();
            assert_eq!(shape(&fast), shape(&reference));
            for (f, r) in fast.iter().flatten().zip(reference.iter().flatten()) {
                assert!((f - r).abs() < 1e-12, "{fast:?} vs {reference:?}");
            }
            all_ties = [all_ties[0] + ties[0], all_ties[1] + ties[1]];
        }
        // The spots must keep testing how ties are split, two ways and three ways.
        assert!(all_ties[0] > 0 && all_ties[1] > 0, "{all_ties:?}");
    }
}
