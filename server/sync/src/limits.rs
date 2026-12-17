//! Per-IP rate limits (SYNC-09), three keyed `governor` limiters held in memory:
//!
//! - `general`: every request, any route (a flood of anything);
//! - `new_key`: a PUT that would create a row, consumed inside the write transaction
//!   only when the stored row is absent, so syncing an existing key never spends it. It
//!   is spent on every new-key attempt first, before the invite code is checked;
//! - `failed_get`: a GET that answers 404, and a new-key PUT with a missing or wrong
//!   invite code, so guessing a key or the invite code is slow and a family's
//!   successful syncs never count.
//!
//! The client IP is the rightmost `X-Forwarded-For` entry (the one Traefik appends, so
//! a client cannot pick it), else the socket peer. The buckets are keyed on that address
//! for IPv4 and on its /64 prefix for IPv6 (see [`bucket_key`]), because one IPv6 client
//! normally controls a whole /64 and could otherwise start every attempt from a fresh
//! address. State is lost on restart, which is fine: the limits only slow a guesser, they
//! protect nothing stored.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::num::NonZeroU32;
use std::sync::Arc;
use std::time::Duration;

use axum::http::HeaderMap;
use governor::clock::Clock;
use governor::{DefaultKeyedRateLimiter, Quota, RateLimiter};

use crate::config::RateLimits;

/// How often the housekeeping task drops idle buckets.
const HOUSEKEEPING_EVERY: Duration = Duration::from_secs(5 * 60);

/// The caller was refused; retry after this many whole seconds (at least one).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Refused {
    pub retry_after_secs: u64,
}

/// The client address the limiters key on, put into the request extensions by the
/// general limiter so handlers do not recompute it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ClientIp(pub IpAddr);

pub struct Limiters {
    general: DefaultKeyedRateLimiter<IpAddr>,
    new_key: DefaultKeyedRateLimiter<IpAddr>,
    failed_get: DefaultKeyedRateLimiter<IpAddr>,
}

fn nonzero(n: u32) -> NonZeroU32 {
    NonZeroU32::new(n).unwrap_or(NonZeroU32::MIN)
}

/// One token comes back every `period`, up to `burst` held at once.
fn per_period(period: Duration, burst: u32) -> Quota {
    let period = if period.is_zero() {
        Duration::from_secs(1)
    } else {
        period
    };
    Quota::with_period(period)
        .unwrap_or_else(|| Quota::per_second(NonZeroU32::MIN))
        .allow_burst(nonzero(burst))
}

impl Limiters {
    pub fn new(limits: &RateLimits) -> Limiters {
        Limiters {
            general: RateLimiter::keyed(
                Quota::per_second(nonzero(limits.general_per_sec))
                    .allow_burst(nonzero(limits.general_burst)),
            ),
            new_key: RateLimiter::keyed(per_period(limits.new_key_period, limits.new_key_burst)),
            failed_get: RateLimiter::keyed(per_period(
                limits.failed_get_period,
                limits.failed_get_burst,
            )),
        }
    }

    /// Spend one token of the all-routes budget.
    pub fn check_general(&self, ip: IpAddr) -> Result<(), Refused> {
        check(&self.general, ip)
    }

    /// Spend one token of the new-key budget. Call only when a row would be created.
    pub fn check_new_key(&self, ip: IpAddr) -> Result<(), Refused> {
        check(&self.new_key, ip)
    }

    /// Spend one token of the failed-lookup budget. Call only on a 404.
    pub fn check_failed_get(&self, ip: IpAddr) -> Result<(), Refused> {
        check(&self.failed_get, ip)
    }

    /// Forget buckets that have refilled completely and give the memory back.
    pub fn housekeeping(&self) {
        for limiter in [&self.general, &self.new_key, &self.failed_get] {
            limiter.retain_recent();
            limiter.shrink_to_fit();
        }
    }
}

/// The address a limiter bucket is keyed on. An IPv4-mapped IPv6 address counts as its
/// IPv4 address; any other IPv6 address is cut to its /64 prefix (the low 64 bits are
/// zeroed), so every address in one subscriber's /64 shares one bucket. IPv4 is unchanged.
pub fn bucket_key(ip: IpAddr) -> IpAddr {
    match ip.to_canonical() {
        IpAddr::V4(v4) => IpAddr::V4(v4),
        IpAddr::V6(v6) => {
            let prefix = u128::from(v6) & (u128::MAX << 64);
            IpAddr::V6(Ipv6Addr::from(prefix))
        }
    }
}

fn check(limiter: &DefaultKeyedRateLimiter<IpAddr>, ip: IpAddr) -> Result<(), Refused> {
    limiter.check_key(&bucket_key(ip)).map_err(|not_until| {
        let wait = not_until.wait_time_from(limiter.clock().now());
        // Round up: telling the client "0" would invite an immediate retry.
        let secs = wait.as_secs() + u64::from(wait.subsec_nanos() > 0);
        Refused {
            retry_after_secs: secs.max(1),
        }
    })
}

/// Start the periodic cleanup. Called from `main` only; tests have no background task.
pub fn spawn_housekeeping(limiters: Arc<Limiters>) {
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(HOUSEKEEPING_EVERY);
        loop {
            tick.tick().await;
            limiters.housekeeping();
        }
    });
}

/// The rightmost non-empty, parsable `X-Forwarded-For` entry, else the socket peer,
/// else `0.0.0.0` (in-process tests have no peer).
pub fn client_ip(headers: &HeaderMap, peer: Option<SocketAddr>) -> IpAddr {
    let forwarded = headers
        .get_all("x-forwarded-for")
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(','))
        .map(str::trim)
        .rfind(|entry| !entry.is_empty())
        .and_then(|entry| entry.parse::<IpAddr>().ok());
    forwarded
        .or_else(|| peer.map(|p| p.ip()))
        .unwrap_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    fn headers(values: &[&str]) -> HeaderMap {
        let mut map = HeaderMap::new();
        for v in values {
            map.append("x-forwarded-for", HeaderValue::from_str(v).unwrap());
        }
        map
    }

    fn peer(ip: [u8; 4]) -> Option<SocketAddr> {
        Some(SocketAddr::from((ip, 4000)))
    }

    #[test]
    fn rightmost_entry_wins() {
        let ip = client_ip(&headers(&["9.9.9.9, 1.2.3.4"]), peer([10, 0, 0, 1]));
        assert_eq!(ip, "1.2.3.4".parse::<IpAddr>().unwrap());
    }

    #[test]
    fn several_header_lines_count_as_one_list() {
        let ip = client_ip(&headers(&["9.9.9.9", "5.6.7.8"]), None);
        assert_eq!(ip, "5.6.7.8".parse::<IpAddr>().unwrap());
    }

    #[test]
    fn empty_and_garbage_entries_are_skipped_or_fall_back_to_the_peer() {
        let ip = client_ip(&headers(&["1.2.3.4, "]), peer([10, 0, 0, 1]));
        assert_eq!(ip, "1.2.3.4".parse::<IpAddr>().unwrap());
        let ip = client_ip(&headers(&["not an ip"]), peer([10, 0, 0, 1]));
        assert_eq!(ip, "10.0.0.1".parse::<IpAddr>().unwrap());
    }

    #[test]
    fn no_header_uses_the_peer_then_unspecified() {
        let ip = client_ip(&HeaderMap::new(), peer([10, 0, 0, 2]));
        assert_eq!(ip, "10.0.0.2".parse::<IpAddr>().unwrap());
        assert_eq!(
            client_ip(&HeaderMap::new(), None),
            IpAddr::V4(Ipv4Addr::UNSPECIFIED)
        );
    }

    #[test]
    fn ipv4_buckets_are_the_address_itself() {
        let ip: IpAddr = "203.0.113.10".parse().unwrap();
        assert_eq!(bucket_key(ip), ip);
    }

    #[test]
    fn ipv6_buckets_are_the_64_prefix() {
        let a: IpAddr = "2001:db8:1:2:aaaa:bbbb:cccc:dddd".parse().unwrap();
        let b: IpAddr = "2001:db8:1:2::1".parse().unwrap();
        let other: IpAddr = "2001:db8:1:3::1".parse().unwrap();
        assert_eq!(bucket_key(a), bucket_key(b));
        assert_eq!(bucket_key(a), "2001:db8:1:2::".parse::<IpAddr>().unwrap());
        assert_ne!(bucket_key(a), bucket_key(other));
    }

    #[test]
    fn an_ipv4_mapped_ipv6_address_uses_its_ipv4_bucket() {
        let mapped: IpAddr = "::ffff:203.0.113.10".parse().unwrap();
        assert_eq!(
            bucket_key(mapped),
            "203.0.113.10".parse::<IpAddr>().unwrap()
        );
    }

    #[test]
    fn ipv6_entries_parse() {
        let ip = client_ip(&headers(&["2001:db8::1"]), None);
        assert_eq!(ip, "2001:db8::1".parse::<IpAddr>().unwrap());
    }
}
