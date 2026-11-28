//! The `sizeKey` of a part: the product of up to three dimensions in its name.

/// Parses the dimensions out of a part name, for example `Plate 2 x 4` gives 8.
pub fn size_key(_name: &str) -> Option<f64> {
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
    fn extra_whitespace_is_fine() {
        assert_eq!(size_key("  Plate   2  x   4  "), Some(8.0));
    }
}
