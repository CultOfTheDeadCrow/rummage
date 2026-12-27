//! The `sizeKey` of a part: the product of up to three dimensions in its name.

/// Most dimensions that are multiplied; the rest of the name is ignored.
const MAX_DIMENSIONS: usize = 3;

/// ASCII digits with an optional `.digits`; a token with letters glued on is not a number.
fn number(tok: &str) -> Option<f64> {
    let (whole, frac) = match tok.split_once('.') {
        Some((w, f)) => (w, Some(f)),
        None => (tok, None),
    };
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if !digits(whole) || frac.is_some_and(|f| !digits(f)) {
        return None;
    }
    tok.parse().ok()
}

/// `digits/digits` with a non-zero denominator.
fn fraction(tok: &str) -> Option<f64> {
    let (n, d) = tok.split_once('/')?;
    let n = number(n).filter(|_| !n.contains('.'))?;
    let d = number(d).filter(|_| !d.contains('.'))?;
    (d != 0.0).then_some(n / d)
}

/// A trailing comma is punctuation (`Plate 1 x 2, Top Clip`), not part of the number.
fn clean(tok: &str) -> &str {
    tok.strip_suffix(',').unwrap_or(tok)
}

/// A dimension starting at `toks[i]`: a number with an optional fraction after it
/// (a mixed number such as `1 1/3`), or a standalone fraction. Gives the value and
/// the index of the next token.
fn dimension(toks: &[&str], i: usize) -> Option<(f64, usize)> {
    let tok = clean(toks.get(i)?);
    if let Some(n) = number(tok) {
        return match toks.get(i + 1).and_then(|t| fraction(clean(t))) {
            Some(f) => Some((n + f, i + 2)),
            None => Some((n, i + 1)),
        };
    }
    fraction(tok).map(|f| (f, i + 1))
}

/// Parses the dimensions out of a part name, for example `Plate 2 x 4` gives 8.
///
/// Finds the first `<dim> x <dim>` and keeps taking `x <dim>` while it repeats, up
/// to three dimensions. The result is their product rounded to two decimals, or
/// `None` when the name has no such pattern.
pub fn size_key(name: &str) -> Option<f64> {
    let toks: Vec<&str> = name.split_whitespace().collect();
    for start in 0..toks.len() {
        let Some((first, mut next)) = dimension(&toks, start) else {
            continue;
        };
        let mut product = first;
        let mut count = 1;
        while count < MAX_DIMENSIONS && toks.get(next).is_some_and(|t| t.eq_ignore_ascii_case("x"))
        {
            let Some((dim, after)) = dimension(&toks, next + 1) else {
                break;
            };
            product *= dim;
            count += 1;
            next = after;
        }
        if count >= 2 {
            return Some((product * 100.0).round() / 100.0);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::size_key;

    #[test]
    fn plate_two_by_four() {
        assert_eq!(size_key("Plate 2 x 4"), Some(8.0));
    }

    #[test]
    fn three_dimensions_multiply() {
        assert_eq!(size_key("Brick 1 x 2 x 3"), Some(6.0));
    }

    #[test]
    fn capital_x_and_trailing_words() {
        assert_eq!(
            size_key("Brick 1 X 1 with Blue 'C' Print (Serif Font)"),
            Some(1.0)
        );
    }

    #[test]
    fn mixed_number_dimension() {
        assert_eq!(size_key("Brick Curved 1 x 4 x 1 1/3 No Studs"), Some(5.33));
    }

    #[test]
    fn leading_angle_is_skipped() {
        assert_eq!(size_key("Slope 45 2 x 2 Double"), Some(4.0));
    }

    #[test]
    fn tile_round() {
        assert_eq!(size_key("Tile Round 2 x 2"), Some(4.0));
    }

    #[test]
    fn decimal_dimensions() {
        assert_eq!(size_key("Sail Trapezoid 17.5 x 14.5"), Some(253.75));
    }

    #[test]
    fn at_most_three_dimensions() {
        assert_eq!(size_key("Plane, Bottom 18 x 16 x 1 x 1 1/3"), Some(288.0));
    }

    #[test]
    fn standalone_fraction_dimension() {
        assert_eq!(size_key("Brick 2 x 2 x 2/3"), Some(2.67));
    }

    #[test]
    fn no_dimensions_is_none() {
        assert_eq!(size_key("Minifig Head"), None);
    }

    #[test]
    fn parentheses_without_dimensions_is_none() {
        assert_eq!(size_key("Technic Slope Short (Wing Front)"), None);
    }

    #[test]
    fn units_glued_to_numbers_do_not_parse() {
        assert_eq!(size_key("Wheel 14mm D. x 9.9mm Technic Racing Small"), None);
    }

    #[test]
    fn empty_name_is_none() {
        assert_eq!(size_key(""), None);
    }

    #[test]
    fn a_lone_x_is_none() {
        assert_eq!(size_key("x"), None);
        assert_eq!(size_key("Brick x 4"), None);
        assert_eq!(size_key("Brick 2 x"), None);
    }

    #[test]
    fn zero_denominator_is_not_a_fraction() {
        assert_eq!(size_key("Brick 2 x 3/0"), None);
    }

    #[test]
    fn a_comma_after_the_last_dimension_is_punctuation() {
        assert_eq!(
            size_key("Plate Special 1 x 2, Top Clip [Open O]"),
            Some(2.0)
        );
        assert_eq!(size_key("Wedge Plate 8 x 3, 22\u{b0} Right"), Some(24.0));
        assert_eq!(size_key("Brick Curved 1 x 4 x 1 1/3, No Studs"), Some(5.33));
    }

    #[test]
    fn brackets_and_units_still_do_not_parse() {
        assert_eq!(size_key("Wheel Smooth 24 x 14mm with Pin Hole"), None);
        assert_eq!(size_key("Technic Seat / Chair [3 x 2 Base]"), None);
    }

    #[test]
    fn extra_whitespace_is_fine() {
        assert_eq!(size_key("  Plate   2  x   4  "), Some(8.0));
    }
}
