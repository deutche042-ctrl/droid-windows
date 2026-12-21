//! Small dependency-free encoding helpers for attachment data and safe file names.

const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let bytes = input.trim().as_bytes();
    if !bytes.len().is_multiple_of(4) {
        return Err("Attachment data is not valid base64.".to_string());
    }
    let mut out = Vec::with_capacity(bytes.len() / 4 * 3);
    let mut index = 0;
    while index < bytes.len() {
        let a = decode_char(bytes[index])?;
        let b = decode_char(bytes[index + 1])?;
        let c = bytes[index + 2];
        let d = bytes[index + 3];
        out.push((a << 2) | (b >> 4));
        if c != b'=' {
            let c = decode_char(c)?;
            out.push((b << 4) | (c >> 2));
            if d != b'=' {
                let d = decode_char(d)?;
                out.push((c << 6) | d);
            }
        } else if d != b'=' {
            return Err("Attachment data is not valid base64.".to_string());
        }
        index += 4;
    }
    Ok(out)
}

fn decode_char(value: u8) -> Result<u8, String> {
    match value {
        b'A'..=b'Z' => Ok(value - b'A'),
        b'a'..=b'z' => Ok(value - b'a' + 26),
        b'0'..=b'9' => Ok(value - b'0' + 52),
        b'+' => Ok(62),
        b'/' => Ok(63),
        _ => Err("Attachment data is not valid base64.".to_string()),
    }
}

pub fn encode_base64(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = chunk.get(1).copied().unwrap_or(0) as u32;
        let b2 = chunk.get(2).copied().unwrap_or(0) as u32;
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(ALPHABET[((triple >> 18) & 0x3f) as usize] as char);
        out.push(ALPHABET[((triple >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            ALPHABET[((triple >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            ALPHABET[(triple & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

pub fn safe_file_name(name: &str) -> String {
    let filtered: String = name
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '_' | '-' | ' ') {
                ch
            } else {
                '_'
            }
        })
        .take(96)
        .collect();
    let trimmed = filtered.trim().trim_matches('.').to_string();
    if trimmed.is_empty() {
        "attachment".to_string()
    } else {
        trimmed
    }
}

pub fn is_text_like(name: &str, mime_type: Option<&str>) -> bool {
    if let Some(mime) = mime_type {
        if mime.starts_with("text/")
            || matches!(
                mime,
                "application/json"
                    | "application/xml"
                    | "application/javascript"
                    | "application/typescript"
                    | "image/svg+xml"
            )
        {
            return true;
        }
    }
    let lower = name.to_ascii_lowercase();
    let Some((_, ext)) = lower.rsplit_once('.') else {
        return false;
    };
    matches!(
        ext,
        "txt"
            | "md"
            | "markdown"
            | "json"
            | "jsonl"
            | "csv"
            | "tsv"
            | "xml"
            | "yaml"
            | "yml"
            | "toml"
            | "ini"
            | "log"
            | "html"
            | "htm"
            | "css"
            | "js"
            | "mjs"
            | "cjs"
            | "jsx"
            | "ts"
            | "tsx"
            | "py"
            | "rs"
            | "go"
            | "java"
            | "kt"
            | "c"
            | "h"
            | "cpp"
            | "hpp"
            | "cs"
            | "ps1"
            | "sh"
            | "bat"
            | "cmd"
            | "sql"
            | "svg"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_round_trip() {
        for value in [b"".as_slice(), b"f", b"fo", b"foo", b"hello world"] {
            let encoded = encode_base64(value);
            assert_eq!(decode_base64(&encoded).expect("decode"), value);
        }
        assert!(decode_base64("not base64!").is_err());
    }

    #[test]
    fn safe_names_and_text_detection() {
        assert_eq!(safe_file_name("../../evil name!.txt"), "_.._evil name_.txt");
        assert_eq!(safe_file_name(""), "attachment");
        assert!(is_text_like("notes.md", None));
        assert!(is_text_like("data.bin", Some("application/json")));
        assert!(!is_text_like("photo.png", Some("image/png")));
    }
}
