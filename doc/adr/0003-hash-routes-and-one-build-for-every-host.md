---
title: 3. Hash routes and one build for every host
description: >-
  The application keeps its route in the hash part of the address and uses
  relative asset paths, so a single build works at the root of a local server
  and under a sub-path on static hosting, with no server rewrite rules. The
  price is addresses with a # in them.
status: accepted
date: 2026-12-24
---

# 3. Hash routes and one build for every host

Date: 2026-12-24

## Status

Accepted

## Context

The application is served in two places. A container serves it at the root of `localhost`. GitHub Pages serves a project site under a sub-path named after the repository.

A single-page application with ordinary paths, such as `/projects/42/guests`, needs two things from its host. The host must answer every such path with the same `index.html`, and the application must know the path it is mounted under so that its links and assets resolve. A container can be configured for both. GitHub Pages cannot rewrite paths: the usual workaround is a copy of the page served as the "not found" document, which answers with a 404 status. The mount path also has to be fixed at build time, so each host needs its own build.

Keeping the route in the hash, as in `index.html#/projects/42/guests`, sidesteps both needs. The browser never sends the hash to the server, so the server only ever serves one file. If the assets are referenced by relative paths as well, nothing in the build depends on where it is mounted.

Ordinary paths look cleaner and are what search engines index. Neither matters for an application whose content is private data in the browser and whose only public pages are the application itself.

## Decision

We will use hash-based routing, and we will build with relative asset paths. One build will serve every host and every mount path.

We will carry the content security policy in the page itself, as a `meta` tag, instead of a server header. A static host cannot set headers, and the policy must apply wherever the build is served.

## Consequences

The build is identical for the container and for static hosting. A test can serve the same files under a sub-path to catch path problems before they reach a public site. No host needs rewrite rules, and the application also works when opened from a plain file server.

Addresses contain a `#`. Links to a section inside a page cannot use the hash, because it already holds the route, so in-page navigation scrolls by script instead.

A content security policy in a `meta` tag cannot express everything a header can. Directives such as `frame-ancestors` and reporting are unavailable. The policy still restricts scripts, styles and connections to the application's own origin, which is the protection that matters for an application that must not talk to any server.

Moving to ordinary paths later would change every address. Saved links and browser history would stop working unless the application redirected the old form.
