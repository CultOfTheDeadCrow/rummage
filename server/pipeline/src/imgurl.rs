//! Image URLs: the dumps point at Rebrickable's CDN, the output points at the
//! same-origin `/img/` path (PIPE-07). No third-party URL ever reaches a user's
//! device, so the app makes no request to another host.

use crate::error::PipelineError;

pub const CDN_PREFIX: &str = "https://cdn.rebrickable.com/media";

/// `""` is no image (`None`). `https://cdn.rebrickable.com/media/x` is `/img/x`.
/// Anything else fails the run naming the URL, so a new host cannot leak through.
pub fn rewrite_img(url: &str) -> Result<Option<String>, PipelineError> {
    if url.is_empty() {
        return Ok(None);
    }
    let unexpected = || PipelineError::UnexpectedImageHost {
        url: url.to_string(),
    };
    let rest = url
        .strip_prefix(CDN_PREFIX)
        .and_then(|r| r.strip_prefix('/'))
        .ok_or_else(unexpected)?;
    // An empty path would give `/img/` (a folder, not an image); `..` would climb out of it.
    if rest.is_empty() || rest.split('/').any(|seg| seg == "..") {
        return Err(unexpected());
    }
    Ok(Some(format!("/img/{rest}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rewrites_element_photo() {
        assert_eq!(
            rewrite_img("https://cdn.rebrickable.com/media/parts/elements/6166107.jpg").unwrap(),
            Some("/img/parts/elements/6166107.jpg".to_string())
        );
    }

    #[test]
    fn rewrites_set_image() {
        assert_eq!(
            rewrite_img("https://cdn.rebrickable.com/media/sets/0003977811-1.jpg").unwrap(),
            Some("/img/sets/0003977811-1.jpg".to_string())
        );
    }

    #[test]
    fn empty_is_none() {
        assert_eq!(rewrite_img("").unwrap(), None);
    }

    #[test]
    fn foreign_host_fails() {
        let err = rewrite_img("https://example.com/x.jpg").unwrap_err();
        assert!(matches!(err, PipelineError::UnexpectedImageHost { .. }));
        assert!(err.to_string().contains("https://example.com/x.jpg"));
    }

    #[test]
    fn prefix_without_slash_fails() {
        assert!(rewrite_img("https://cdn.rebrickable.com/mediax/y").is_err());
    }

    #[test]
    fn bare_prefix_is_never_img_slash() {
        assert!(rewrite_img("https://cdn.rebrickable.com/media/").is_err());
        assert!(rewrite_img("https://cdn.rebrickable.com/media").is_err());
    }

    #[test]
    fn parent_segment_fails() {
        assert!(rewrite_img("https://cdn.rebrickable.com/media/../secret.png").is_err());
    }

    #[test]
    fn plain_http_fails() {
        assert!(rewrite_img("http://cdn.rebrickable.com/media/x.jpg").is_err());
    }
}
