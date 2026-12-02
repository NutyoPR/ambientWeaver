//! Waveform envelope for the window: the shape of a clip, small enough to draw every frame.
//!
//! Peaks are computed on the control thread when a lane is loaded — never in the audio
//! callback — and are pure data, so they can be unit-tested without a device.

/// Buckets kept per lane. 1024 values is ~4 KB, far more than a lane-wide canvas can show.
pub const PEAK_BUCKETS: usize = 1024;

/// Per-bucket absolute peak over the whole clip, channels kept separate and reduced by maximum.
///
/// Taking the maximum across channels (rather than averaging them) is deliberate: an
/// out-of-phase stereo clip averages to silence but is perfectly audible, and a waveform that
/// draws it as flat would be a lie.
pub fn peaks(samples: &[f32], channels: u16, buckets: usize) -> Vec<f32> {
    let channels = usize::from(channels.max(1));
    let frames = samples.len() / channels;
    let buckets = buckets.max(1);
    let mut out = vec![0.0f32; buckets];
    if frames == 0 {
        return out;
    }
    for (index, bucket) in out.iter_mut().enumerate() {
        // Integer arithmetic keeps bucket edges exact, and every bucket gets at least one frame.
        let start = index * frames / buckets;
        let end = ((index + 1) * frames / buckets).max(start + 1).min(frames);
        let mut peak = 0.0f32;
        for frame in start..end {
            let base = frame * channels;
            for channel in 0..channels {
                peak = peak.max(samples[base + channel].abs());
            }
        }
        *bucket = peak;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mono(values: &[f32]) -> &[f32] {
        values
    }

    #[test]
    fn silence_draws_a_flat_line() {
        let quiet = vec![0.0; 4_800];
        let drawn = peaks(mono(&quiet), 1, 64);
        assert_eq!(drawn.len(), 64);
        assert!(drawn.iter().all(|peak| *peak == 0.0));
    }

    #[test]
    fn a_steady_signal_reaches_full_height_in_every_bucket() {
        let steady = vec![0.5; 4_800];
        let drawn = peaks(&steady, 1, 32);
        assert!(drawn.iter().all(|peak| (peak - 0.5).abs() < 1e-6));
    }

    #[test]
    fn one_loud_frame_shows_up_only_where_it_is() {
        let mut clip = vec![0.1; 4_800];
        clip[2_400] = 1.0;
        let drawn = peaks(&clip, 1, 100);
        let loud: Vec<usize> = drawn
            .iter()
            .enumerate()
            .filter(|(_, peak)| **peak > 0.9)
            .map(|(index, _)| index)
            .collect();
        assert_eq!(loud, vec![50], "bucket 50 covers frames 2400..2448");
    }

    #[test]
    fn the_louder_channel_is_the_one_drawn() {
        // Left silent, right loud: averaging would hide it, taking the maximum does not.
        let interleaved = [0.0, 0.8, 0.0, 0.8, 0.0, 0.8, 0.0, 0.8];
        let drawn = peaks(&interleaved, 2, 2);
        assert!(drawn.iter().all(|peak| (peak - 0.8).abs() < 1e-6));
    }

    #[test]
    fn more_buckets_than_frames_spreads_each_frame_over_several_buckets() {
        let short = [0.3, -0.3, 0.9, -0.9];
        let drawn = peaks(&short, 1, 16);
        assert_eq!(drawn.len(), 16);
        // Sixteen buckets over four frames: each frame fills four buckets, in order.
        assert!((drawn[0] - 0.3).abs() < 1e-6);
        assert!((drawn[3] - 0.3).abs() < 1e-6);
        assert!((drawn[12] - 0.9).abs() < 1e-6);
        assert!((drawn[15] - 0.9).abs() < 1e-6);
    }

    #[test]
    fn an_empty_clip_draws_zeros_instead_of_panicking() {
        assert_eq!(peaks(&[], 2, 8), vec![0.0; 8]);
        assert_eq!(peaks(&[], 2, 0), vec![0.0; 1]);
    }

    #[test]
    fn zero_buckets_is_rounded_up_to_one() {
        let drawn = peaks(&[0.4, 0.2], 1, 0);
        assert_eq!(drawn, vec![0.4]);
    }
}
