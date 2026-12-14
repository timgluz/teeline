use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::str::FromStr;
use std::sync::LazyLock;

use regex::Regex;

static KEY_VALUE_MATCHER: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(?P<key>\w+)\s*:\s*(?P<val>.+)$").unwrap());

#[derive(Debug, Clone)]
pub struct OptTour {
    pub name: String,
    pub comment: String,
    pub dimension: usize,
    pub route: Vec<usize>,
}

#[derive(Debug, PartialEq)]
enum ParseState {
    Header,
    TourSection,
    End,
}

pub fn read_from_file(path: &Path) -> Result<OptTour, String> {
    let f = File::open(path).map_err(|e| format!("opt_tour: cannot open file: {e}"))?;
    parse_from_reader(BufReader::new(f))
}

#[cfg(test)]
pub(crate) fn parse_from_str(text: &str) -> Result<OptTour, String> {
    parse_from_reader(text.as_bytes())
}

/// Strict parser for uploaded `.tour` files.
///
/// Accepts standard TSPLIB tours and Teeline's `NAME`-only export. Unlike the
/// CLI parser, it requires `TOUR_SECTION`, validates optional `TYPE` and
/// `DIMENSION` fields, and rejects malformed tokens instead of ignoring them.
pub fn parse_uploaded_tour(text: &str) -> Result<OptTour, String> {
    let mut metadata: HashMap<String, String> = HashMap::new();
    let mut route: Vec<usize> = Vec::new();
    let mut state = ParseState::Header;

    for (line_index, raw) in text.lines().enumerate() {
        let line = if line_index == 0 {
            raw.trim_start_matches('\u{feff}').trim()
        } else {
            raw.trim()
        };
        if line.is_empty() {
            continue;
        }
        let line = line.to_uppercase();

        match state {
            ParseState::Header => {
                if line == "EOF" {
                    break;
                }
                if line == "TOUR_SECTION" {
                    state = ParseState::TourSection;
                } else if let Some(caps) = KEY_VALUE_MATCHER.captures(&line) {
                    metadata.insert(caps["key"].to_string(), caps["val"].trim().to_string());
                } else {
                    return Err(format!("opt_tour: unexpected header line: {}", line));
                }
            }
            ParseState::TourSection => {
                if line == "EOF" {
                    state = ParseState::End;
                    continue;
                }
                let tokens: Vec<&str> = line.split_whitespace().collect();
                let mut terminated = false;
                for (i, token) in tokens.iter().enumerate() {
                    match isize::from_str(token) {
                        Ok(-1) => {
                            if i + 1 != tokens.len() {
                                return Err("opt_tour: unexpected tokens after -1 in TOUR_SECTION"
                                    .to_string());
                            }
                            terminated = true;
                        }
                        Ok(id) if id > 0 => route.push(id as usize),
                        Ok(id) => {
                            return Err(format!("opt_tour: invalid city id {id} in TOUR_SECTION"));
                        }
                        Err(_) => {
                            return Err(format!(
                                "opt_tour: invalid token '{}' in TOUR_SECTION",
                                token
                            ));
                        }
                    }
                    if terminated {
                        break;
                    }
                }
                if terminated {
                    state = ParseState::End;
                }
            }
            ParseState::End => {
                if line != "EOF" {
                    return Err(format!(
                        "opt_tour: unexpected content after TOUR_SECTION terminator: {}",
                        line
                    ));
                }
            }
        }
    }

    if state == ParseState::Header {
        return Err("opt_tour: missing TOUR_SECTION".to_string());
    }
    if route.is_empty() {
        return Err("opt_tour: TOUR_SECTION contains no city ids".to_string());
    }

    let doc_type = metadata.get("TYPE").map(|s| s.as_str()).unwrap_or("TOUR");
    if doc_type != "TOUR" {
        return Err(format!(
            "opt_tour: expected TYPE : TOUR, found TYPE : {doc_type}"
        ));
    }

    let declared_dimension = match metadata.get("DIMENSION") {
        Some(raw) => Some(
            raw.parse::<usize>()
                .map_err(|_| format!("opt_tour: invalid DIMENSION '{raw}'"))?,
        ),
        None => None,
    };
    if let Some(dimension) = declared_dimension
        && dimension != route.len()
    {
        return Err(format!(
            "opt_tour: dimension mismatch: DIMENSION={dimension} but parsed {} cities",
            route.len()
        ));
    }

    Ok(OptTour {
        name: metadata
            .get("NAME")
            .cloned()
            .unwrap_or_else(|| "unknown".to_string()),
        comment: metadata.get("COMMENT").cloned().unwrap_or_default(),
        dimension: declared_dimension.unwrap_or(route.len()),
        route,
    })
}

fn parse_from_reader<R: BufRead>(reader: R) -> Result<OptTour, String> {
    let mut metadata: HashMap<String, String> = HashMap::new();
    let mut route: Vec<usize> = Vec::new();
    let mut state = ParseState::Header;

    for line_result in reader.lines() {
        let raw = line_result.map_err(|e| format!("opt_tour: read error: {e}"))?;
        let line = raw.trim().to_uppercase();

        if line == "EOF" || state == ParseState::End {
            break;
        }

        match state {
            ParseState::Header => {
                if line == "TOUR_SECTION" {
                    state = ParseState::TourSection;
                } else if let Some(caps) = KEY_VALUE_MATCHER.captures(&line) {
                    metadata.insert(caps["key"].to_string(), caps["val"].trim().to_string());
                }
            }
            ParseState::TourSection => {
                for token in line.split_whitespace() {
                    match isize::from_str(token) {
                        Ok(-1) => {
                            state = ParseState::End;
                            break;
                        }
                        Ok(id) if id > 0 => route.push(id as usize),
                        _ => {}
                    }
                }
            }
            ParseState::End => break,
        }
    }

    let doc_type = metadata.get("TYPE").map(|s| s.as_str()).unwrap_or("");
    if doc_type != "TOUR" {
        return Err(format!(
            "opt_tour: expected TYPE : TOUR, found TYPE : {doc_type}"
        ));
    }

    let dimension: usize = metadata
        .get("DIMENSION")
        .and_then(|v| v.trim().parse().ok())
        .unwrap_or(0);

    if route.len() != dimension {
        return Err(format!(
            "opt_tour: dimension mismatch — DIMENSION={dimension} but parsed {} cities",
            route.len()
        ));
    }

    Ok(OptTour {
        name: metadata
            .get("NAME")
            .cloned()
            .unwrap_or_else(|| "unknown".to_string()),
        comment: metadata.get("COMMENT").cloned().unwrap_or_default(),
        dimension,
        route,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const VALID_TOUR: &str = "\
NAME : test3.opt.tour
COMMENT : three-city test
TYPE : TOUR
DIMENSION : 3
TOUR_SECTION
1
2
3
-1
EOF";

    const MULTI_ID_LINE_TOUR: &str = "\
NAME : test4.opt.tour
TYPE : TOUR
DIMENSION : 4
TOUR_SECTION
1 2
3 4
-1
EOF";

    const WRONG_TYPE_TOUR: &str = "\
NAME : bad.tsp
TYPE : TSP
DIMENSION : 3
TOUR_SECTION
1 2 3
-1
EOF";

    const DIMENSION_MISMATCH_TOUR: &str = "\
NAME : bad.opt.tour
TYPE : TOUR
DIMENSION : 5
TOUR_SECTION
1
2
3
-1
EOF";

    #[test]
    fn test_parse_valid_tour() {
        let result = parse_from_str(VALID_TOUR).unwrap();
        assert_eq!(result.name, "TEST3.OPT.TOUR");
        assert_eq!(result.dimension, 3);
        assert_eq!(result.route, vec![1usize, 2, 3]);
    }

    #[test]
    fn test_parse_tour_multiple_ids_per_line() {
        let result = parse_from_str(MULTI_ID_LINE_TOUR).unwrap();
        assert_eq!(result.dimension, 4);
        assert_eq!(result.route, vec![1usize, 2, 3, 4]);
    }

    #[test]
    fn test_parse_returns_error_on_wrong_type() {
        let result = parse_from_str(WRONG_TYPE_TOUR);
        assert!(result.is_err());
        let msg = result.unwrap_err();
        assert!(
            msg.contains("TYPE"),
            "error should mention TYPE, got: {msg}"
        );
    }

    #[test]
    fn test_parse_returns_error_on_dimension_mismatch() {
        let result = parse_from_str(DIMENSION_MISMATCH_TOUR);
        assert!(result.is_err());
        let msg = result.unwrap_err();
        assert!(
            msg.contains("dimension") || msg.contains("3") || msg.contains("5"),
            "error should mention dimension mismatch, got: {msg}"
        );
    }

    #[test]
    fn test_parse_tour_eof_terminates_without_minus_one() {
        let input = "\
NAME : eof.opt.tour
TYPE : TOUR
DIMENSION : 2
TOUR_SECTION
1
2
EOF";
        let result = parse_from_str(input).unwrap();
        assert_eq!(result.dimension, 2);
        assert_eq!(result.route, vec![1usize, 2]);
    }

    #[test]
    fn test_parse_tour_missing_name_defaults_to_unknown() {
        let input = "\
TYPE : TOUR
DIMENSION : 2
TOUR_SECTION
1
2
-1
EOF";
        let result = parse_from_str(input).unwrap();
        assert_eq!(result.name, "unknown");
    }

    #[test]
    fn test_parse_tour_invalid_dimension_returns_error() {
        let input = "\
NAME : bad.opt.tour
TYPE : TOUR
DIMENSION : NOT_A_NUMBER
TOUR_SECTION
1
2
-1
EOF";
        let result = parse_from_str(input);
        assert!(result.is_err(), "expected error for non-numeric DIMENSION");
    }

    #[test]
    fn test_read_from_file_nonexistent_path_returns_error() {
        let result = read_from_file(std::path::Path::new("/no/such/file.opt.tour"));
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("opt_tour: cannot open file"));
    }

    #[test]
    fn uploaded_parser_accepts_standard_tsplib_tour() {
        let parsed = parse_uploaded_tour(VALID_TOUR).unwrap();
        assert_eq!(parsed.dimension, 3);
        assert_eq!(parsed.route, vec![1, 2, 3]);
    }

    #[test]
    fn uploaded_parser_accepts_teeline_export_without_type_or_dimension() {
        let input = "NAME: berlin52\nTOUR_SECTION\n1\n3\n2\n-1\nEOF";
        let parsed = parse_uploaded_tour(input).unwrap();
        assert_eq!(parsed.dimension, 3);
        assert_eq!(parsed.route, vec![1, 3, 2]);
    }

    #[test]
    fn uploaded_parser_accepts_fixture_tours() {
        let text = std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/tests/fixtures/berlin52.opt.tour"
        ))
        .unwrap();
        let parsed = parse_uploaded_tour(&text).unwrap();
        assert_eq!(parsed.route.len(), 52);
        assert!(parsed.route.iter().all(|&id| (1..=52).contains(&id)));
    }

    #[test]
    fn uploaded_parser_rejects_missing_tour_section() {
        let err = parse_uploaded_tour("NAME: x\nTYPE: TOUR\n").unwrap_err();
        assert!(err.contains("TOUR_SECTION"), "got: {err}");
    }

    #[test]
    fn uploaded_parser_rejects_wrong_type() {
        let err = parse_uploaded_tour(WRONG_TYPE_TOUR).unwrap_err();
        assert!(err.contains("TYPE"), "got: {err}");
    }

    #[test]
    fn uploaded_parser_rejects_dimension_mismatch() {
        let err = parse_uploaded_tour(DIMENSION_MISMATCH_TOUR).unwrap_err();
        assert!(err.contains("dimension"), "got: {err}");
    }

    #[test]
    fn uploaded_parser_rejects_non_integer_tokens() {
        let input = "NAME: x\nTOUR_SECTION\n1\nabc\n2\n-1\n";
        let err = parse_uploaded_tour(input).unwrap_err();
        assert!(err.contains("invalid token"), "got: {err}");
    }

    #[test]
    fn uploaded_parser_rejects_non_positive_ids() {
        let input = "NAME: x\nTOUR_SECTION\n1\n0\n2\n-1\n";
        let err = parse_uploaded_tour(input).unwrap_err();
        assert!(err.contains("invalid city id"), "got: {err}");
    }

    #[test]
    fn uploaded_parser_rejects_empty_tour_section() {
        let input = "NAME: x\nTOUR_SECTION\n-1\nEOF";
        let err = parse_uploaded_tour(input).unwrap_err();
        assert!(err.contains("no city ids"), "got: {err}");
    }

    #[test]
    fn uploaded_parser_requires_terminator_free_trailing_lines() {
        let input = "NAME: x\nTOUR_SECTION\n1\n2\nEOF\nEXTRA\n";
        let err = parse_uploaded_tour(input).unwrap_err();
        assert!(err.contains("terminator"), "got: {err}");
    }

    #[test]
    fn uploaded_parser_requires_single_line_after_minus_one() {
        let input = "NAME: x\nTOUR_SECTION\n1 2 -1 3\n";
        let err = parse_uploaded_tour(input).unwrap_err();
        assert!(err.contains("after -1"), "got: {err}");
    }
}
