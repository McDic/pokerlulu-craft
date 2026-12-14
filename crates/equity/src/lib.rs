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

use pokercraft_core::utils::FixedSizedCombinationIterator;
use pokercraft_core::{Card, HandRank};
use wasm_bindgen::prelude::*;

// Linked in for its JS bindings: `HUPreflopEquityCache` answers heads-up preflop spots instantly.
pub use pokercraft_core::equity::HUPreflopEquityCache;

/// For each pot, each player's expected share of it (0 to 1), over every possible runout.
///
/// `hands[i]` is player `i`'s hole cards, `board` the community cards dealt so far (0 to 5), and
/// `pots[p]` the indices of the players eligible for pot `p`. `result[p][i]` is player `i`'s
/// expected share of pot `p`; ties split a pot equally; a player not eligible for a pot gets 0.
pub fn pot_shares(
    hands: &[(Card, Card)],
    board: &[Card],
    pots: &[Vec<usize>],
) -> Result<Vec<Vec<f64>>, String> {
    if board.len() > 5 {
        return Err(format!("{} board cards; at most 5", board.len()));
    }
    for pot in pots {
        if pot.is_empty() {
            return Err("a pot with no eligible player".to_string());
        }
        if let Some(&i) = pot.iter().find(|&&i| i >= hands.len()) {
            return Err(format!("pot names player {i}, but there are {} hands", hands.len()));
        }
    }
    let known: Vec<Card> = hands.iter().flat_map(|&(a, b)| [a, b]).chain(board.iter().copied()).collect();
    for (i, card) in known.iter().enumerate() {
        if known[..i].contains(card) {
            return Err(format!("card {card} appears twice"));
        }
    }
    let deck: Vec<Card> = Card::all().into_iter().filter(|c| !known.contains(c)).collect();

    let mut sums = vec![vec![0.0f64; hands.len()]; pots.len()];
    let mut boards: u64 = 0;
    let mut ranks = vec![(0u8, 0u64); hands.len()];
    let mut seven = [Card::default(); 7];
    seven[..board.len()].copy_from_slice(board);

    let mut settle = |rest: &[Card]| -> Result<(), String> {
        seven[board.len()..5].copy_from_slice(rest);
        for (i, &(a, b)) in hands.iter().enumerate() {
            seven[5] = a;
            seven[6] = b;
            let (_, rank) = HandRank::find_best5(&seven).map_err(|e| e.to_string())?;
            ranks[i] = rank.numerize();
        }
        for (p, pot) in pots.iter().enumerate() {
            let best = pot.iter().map(|&i| ranks[i]).max().unwrap_or_default();
            let winners = pot.iter().filter(|&&i| ranks[i] == best).count() as f64;
            for &i in pot {
                if ranks[i] == best {
                    sums[p][i] += 1.0 / winners;
                }
            }
        }
        boards += 1;
        Ok(())
    };

    match 5 - board.len() {
        0 => settle(&[])?,
        1 => FixedSizedCombinationIterator::<Card, 1>::new(deck.into_iter()).try_for_each(|c| settle(&c))?,
        2 => FixedSizedCombinationIterator::<Card, 2>::new(deck.into_iter()).try_for_each(|c| settle(&c))?,
        3 => FixedSizedCombinationIterator::<Card, 3>::new(deck.into_iter()).try_for_each(|c| settle(&c))?,
        4 => FixedSizedCombinationIterator::<Card, 4>::new(deck.into_iter()).try_for_each(|c| settle(&c))?,
        _ => FixedSizedCombinationIterator::<Card, 5>::new(deck.into_iter()).try_for_each(|c| settle(&c))?,
    }

    Ok(sums.into_iter().map(|row| row.into_iter().map(|s| s / boards as f64).collect()).collect())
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
        let end = at + size as usize;
        if end > eligible.len() {
            return Err(JsValue::from_str("potSizes add up to more than eligible holds"));
        }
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
}
