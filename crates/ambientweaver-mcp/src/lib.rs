//! MCP server for the ambientWeaver mixer.
//!
//! The protocol layer here is deliberately transport-agnostic and small: MCP is JSON-RPC 2.0
//! with newline-delimited messages on stdio, so [`Handler`] turns one line of JSON into one
//! line of JSON and [`serve`] pumps a stream. The Tauri app serves the same handler over a
//! Unix socket, which keeps the **engine** — not a second process — as the single authority on
//! mixer state; `ambientweaver-mcp` bridges that socket to stdio for agents that only speak stdio.
//!
//! ```no_run
//! use std::io;
//! use ambientweaver_mcp::{serve, Handler, PathPolicy};
//! # fn make_api() -> Box<dyn ambientweaver_mcp::MixerApi> { unimplemented!() }
//!
//! let mut handler = Handler::new(make_api(), PathPolicy::from_env());
//! serve(&mut handler, io::stdin().lock(), io::stdout().lock()).unwrap();
//! ```

mod handler;
mod jsonrpc;
mod paths;
#[cfg(test)]
mod testing;
mod tools;

pub use handler::{Handler, MixerApi, serve};
pub use paths::{PathPolicy, default_socket_path};

/// Protocol revisions this server knows how to speak. The client picks one during
/// `initialize`; anything else falls back to [`LATEST_PROTOCOL_VERSION`].
pub const SUPPORTED_PROTOCOL_VERSIONS: &[&str] = &["2024-11-05", "2025-03-26", "2025-06-18"];

/// Newest revision implemented here.
pub const LATEST_PROTOCOL_VERSION: &str = "2025-06-18";
