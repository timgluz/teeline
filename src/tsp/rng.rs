use rand::{SeedableRng, rngs::StdRng};

/// Builds the single generator a solver run uses.
///
/// An unset seed draws one value from system entropy; the rest of the run uses the
/// same seeded `StdRng`, so a seeded run and an unseeded run follow the same code path.
pub(crate) fn seeded_rng(seed: Option<u64>) -> StdRng {
    StdRng::seed_from_u64(seed.unwrap_or_else(rand::random::<u64>))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::RngExt;

    #[test]
    fn seeded_rng_replays_the_same_stream() {
        let mut first = seeded_rng(Some(7));
        let mut second = seeded_rng(Some(7));
        for _ in 0..8 {
            assert_eq!(first.random::<u64>(), second.random::<u64>());
        }
    }

    #[test]
    fn seeded_rng_without_a_seed_is_still_usable() {
        let mut rng = seeded_rng(None);
        let _: u64 = rng.random();
    }
}
