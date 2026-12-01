//! Synthesized sounds, played on a dedicated thread (the rodio output stream is
//! not `Send`). The rest of the app talks to it through `AudioHandle`.

use std::f32::consts::TAU;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};

pub const SAMPLE_RATE: u32 = 44_100;
const ALARM_PERIOD: Duration = Duration::from_secs(4);
/// Gap between two strokes of the hour. Matches the notch's CSS swing (1.1 s) and
/// `TOLL_GAP_S` in src/types/task.ts, which releases one bat wave per stroke.
pub const TOLL_GAP: Duration = Duration::from_millis(1100);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SoundCmd {
    Sonar,
    Flutter,
    Bell,
    /// Strikes the hour (`tolls` strokes), then bell + flutter every ~4 s until `AlarmStop`.
    AlarmStart { tolls: u8 },
    AlarmStop,
}

/// Strokes a belfry strikes for an hour of the day (0..=23): 1 to 12, midnight and noon 12.
pub fn toll_count(hour24: u32) -> u8 {
    match hour24 % 12 {
        0 => 12,
        h => h as u8,
    }
}

/// What the alarm loop plays when its deadline passes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Ring {
    /// One stroke of the hour.
    Toll,
    /// The repeating reminder after the hour has been struck.
    Repeat,
}

/// Alarm timing, kept apart from playback so it can be tested. Strokes are timed
/// here rather than queued with a delay in the mixer, so `stop` silences the
/// strokes that have not sounded yet.
#[derive(Debug, Default)]
struct Ringer {
    next: Option<Instant>,
    tolls_left: u8,
}

impl Ringer {
    /// Starts an alarm; returns false if one is already ringing. The first stroke
    /// is played by the caller right away.
    fn start(&mut self, tolls: u8, now: Instant) -> bool {
        if self.next.is_some() {
            return false;
        }
        self.tolls_left = tolls.clamp(1, 12) - 1;
        self.next = Some(now + if self.tolls_left > 0 { TOLL_GAP } else { ALARM_PERIOD });
        true
    }

    fn stop(&mut self) {
        self.next = None;
        self.tolls_left = 0;
    }

    /// Called when `next` has passed: what to play, and the following deadline.
    fn fire(&mut self, now: Instant) -> Ring {
        if self.tolls_left > 0 {
            self.tolls_left -= 1;
            self.next = Some(now + if self.tolls_left > 0 { TOLL_GAP } else { ALARM_PERIOD });
            Ring::Toll
        } else {
            self.next = Some(now + ALARM_PERIOD);
            Ring::Repeat
        }
    }
}

#[derive(Clone)]
pub struct AudioHandle(Sender<SoundCmd>);

impl AudioHandle {
    pub fn send(&self, cmd: SoundCmd) {
        let _ = self.0.send(cmd);
    }
}

// ---------------------------------------------------------------------------
// Synthesis (pure, testable)
// ---------------------------------------------------------------------------

fn secs(n: f32) -> usize {
    (n * SAMPLE_RATE as f32) as usize
}

/// Small deterministic PRNG so sounds are identical on every run.
struct XorShift(u32);
impl XorShift {
    fn next_f32(&mut self) -> f32 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.0 = x;
        (x as f32 / u32::MAX as f32) * 2.0 - 1.0
    }
}

/// Sonar chirp: exponential sine sweep 2 → 6 kHz, with three fading echoes.
pub fn sonar_chirp() -> Vec<f32> {
    let chirp_len = secs(0.18);
    let echo_gap = secs(0.16);
    let mut out = vec![0.0; chirp_len + echo_gap * 3 + secs(0.05)];
    let (f0, f1) = (2_000.0f32, 6_000.0f32);
    let mut chirp = Vec::with_capacity(chirp_len);
    let mut phase = 0.0f32;
    for i in 0..chirp_len {
        let t = i as f32 / chirp_len as f32;
        let f = f0 * (f1 / f0).powf(t);
        phase += TAU * f / SAMPLE_RATE as f32;
        let attack = (i as f32 / secs(0.005) as f32).min(1.0);
        let env = attack * (-4.0 * t).exp();
        chirp.push(phase.sin() * env * 0.5);
    }
    for (k, gain) in [1.0f32, 0.4, 0.16, 0.063].into_iter().enumerate() {
        let start = k * echo_gap;
        for (i, s) in chirp.iter().enumerate() {
            out[start + i] += s * gain;
        }
    }
    out
}

/// Wing flutter: short bursts of low-passed noise.
pub fn wing_flutter() -> Vec<f32> {
    let mut rng = XorShift(0x9E37_79B9);
    let bursts = 12;
    let period = secs(0.04);
    let burst = secs(0.025);
    let mut out = vec![0.0; period * bursts + secs(0.1)];
    // One-pole low-pass around 900 Hz.
    let alpha = 1.0 - (-TAU * 900.0 / SAMPLE_RATE as f32).exp();
    let mut lp = 0.0f32;
    for b in 0..bursts {
        let jitter = ((rng.next_f32() + 1.0) * 0.5 * secs(0.008) as f32) as usize;
        let start = b * period + jitter;
        let loudness = 0.5 + 0.5 * (1.0 - b as f32 / bursts as f32);
        for i in 0..burst {
            let t = i as f32 / burst as f32;
            let env = (std::f32::consts::PI * t).sin();
            lp += alpha * (rng.next_f32() - lp);
            if let Some(s) = out.get_mut(start + i) {
                *s += lp * env * loudness * 0.9;
            }
        }
    }
    out
}

/// Church bell: inharmonic partials, each with its own exponential decay.
pub fn bell_toll() -> Vec<f32> {
    let len = secs(3.5);
    let base = 220.0f32;
    // (ratio, amplitude, decay time constant in seconds)
    let partials = [
        (0.5, 0.35, 2.6),
        (1.0, 0.5, 1.8),
        (1.183, 0.32, 1.4),
        (1.506, 0.25, 1.1),
        (2.0, 0.22, 0.9),
        (2.514, 0.14, 0.7),
        (3.011, 0.1, 0.5),
    ];
    let mut out = vec![0.0; len];
    for (i, s) in out.iter_mut().enumerate() {
        let t = i as f32 / SAMPLE_RATE as f32;
        let attack = (t / 0.004).min(1.0);
        let mut v = 0.0;
        for (ratio, amp, tau) in partials {
            v += (TAU * base * ratio * t).sin() * amp * (-t / tau).exp();
        }
        *s = v * attack * 0.45;
    }
    out
}

// ---------------------------------------------------------------------------
// Playback thread
// ---------------------------------------------------------------------------

struct Bank {
    sonar: Vec<f32>,
    flutter: Vec<f32>,
    bell: Vec<f32>,
}

pub fn spawn() -> AudioHandle {
    let (tx, rx) = mpsc::channel();
    std::thread::Builder::new()
        .name("belfry-audio".into())
        .spawn(move || run(rx))
        .expect("spawn audio thread");
    AudioHandle(tx)
}

fn run(rx: Receiver<SoundCmd>) {
    let bank = Bank { sonar: sonar_chirp(), flutter: wing_flutter(), bell: bell_toll() };
    let device = match rodio::DeviceSinkBuilder::open_default_sink() {
        Ok(d) => Some(d),
        Err(e) => {
            eprintln!("[belfry] no audio output ({e}), running silent");
            None
        }
    };
    let play = |samples: &[f32]| {
        if let Some(d) = &device {
            d.mixer().add(buffer(samples));
        }
    };

    let mut ringer = Ringer::default();
    loop {
        let cmd = match ringer.next {
            Some(at) => match rx.recv_timeout(at.saturating_duration_since(Instant::now())) {
                Ok(c) => Some(c),
                Err(RecvTimeoutError::Timeout) => None,
                Err(RecvTimeoutError::Disconnected) => return,
            },
            None => match rx.recv() {
                Ok(c) => Some(c),
                Err(_) => return,
            },
        };
        match cmd {
            None => match ringer.fire(Instant::now()) {
                Ring::Toll => play(&bank.bell),
                Ring::Repeat => {
                    play(&bank.bell);
                    play(&bank.flutter);
                }
            },
            Some(SoundCmd::Sonar) => play(&bank.sonar),
            Some(SoundCmd::Flutter) => play(&bank.flutter),
            Some(SoundCmd::Bell) => play(&bank.bell),
            Some(SoundCmd::AlarmStart { tolls }) => {
                if ringer.start(tolls, Instant::now()) {
                    play(&bank.bell);
                    play(&bank.flutter);
                }
            }
            Some(SoundCmd::AlarmStop) => ringer.stop(),
        }
    }
}

fn buffer(samples: &[f32]) -> rodio::buffer::SamplesBuffer {
    rodio::buffer::SamplesBuffer::new(
        std::num::NonZeroU16::new(1).unwrap(),
        std::num::NonZeroU32::new(SAMPLE_RATE).unwrap(),
        samples.to_vec(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(s: &[f32]) {
        assert!(!s.is_empty());
        assert!(s.iter().all(|v| v.is_finite()));
        let peak = s.iter().fold(0.0f32, |m, v| m.max(v.abs()));
        assert!(peak > 0.05, "audible, peak {peak}");
        assert!(peak <= 1.0, "no clipping, peak {peak}");
    }

    #[test]
    fn sounds_are_audible_and_do_not_clip() {
        check(&sonar_chirp());
        check(&wing_flutter());
        check(&bell_toll());
    }

    #[test]
    fn toll_count_strikes_the_twelve_hour_clock() {
        assert_eq!(toll_count(0), 12);
        assert_eq!(toll_count(1), 1);
        assert_eq!(toll_count(11), 11);
        assert_eq!(toll_count(12), 12);
        assert_eq!(toll_count(15), 3);
        assert_eq!(toll_count(23), 11);
        for h in 0..24 {
            assert!((1..=12).contains(&toll_count(h)));
        }
    }

    #[test]
    fn ringer_strikes_each_toll_then_repeats() {
        let t0 = Instant::now();
        let mut r = Ringer::default();
        assert!(r.start(3, t0));
        assert!(!r.start(3, t0), "a second start while ringing is ignored");
        // Stroke 1 was played by start(); strokes 2 and 3 follow, TOLL_GAP apart.
        assert_eq!(r.next, Some(t0 + TOLL_GAP));
        let t1 = t0 + TOLL_GAP;
        assert_eq!(r.fire(t1), Ring::Toll);
        assert_eq!(r.next, Some(t1 + TOLL_GAP));
        let t2 = t1 + TOLL_GAP;
        assert_eq!(r.fire(t2), Ring::Toll);
        assert_eq!(r.next, Some(t2 + ALARM_PERIOD));
        assert_eq!(r.fire(t2 + ALARM_PERIOD), Ring::Repeat);
    }

    #[test]
    fn ringer_stop_cancels_pending_tolls() {
        let t0 = Instant::now();
        let mut r = Ringer::default();
        r.start(12, t0);
        r.stop();
        assert_eq!(r.next, None);
        assert_eq!(r.tolls_left, 0);
        assert!(r.start(1, t0), "can ring again after a stop");
        assert_eq!(r.next, Some(t0 + ALARM_PERIOD), "a single stroke goes straight to repeats");
    }

    #[test]
    fn bell_decays() {
        let b = bell_toll();
        let rms = |s: &[f32]| (s.iter().map(|v| v * v).sum::<f32>() / s.len() as f32).sqrt();
        let n = b.len() / 4;
        assert!(rms(&b[..n]) > 4.0 * rms(&b[3 * n..]));
    }
}
