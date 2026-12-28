# Traffitect — Game Design Concept

## Status

This document records the high-level concept carried forward from the `experiment/clipper2` branch. It is a product direction, not a detailed road-editor specification or authorization to implement future features.

## Overview

Traffitect is a browser-based 3D game about designing road infrastructure and observing traffic flow. The player designs a transportation network, improves its connectivity, and sees how vehicles use the resulting roads.

The central gameplay idea is **build road infrastructure and observe the consequences for traffic**. Traffic must be governed by an actual transport network, not merely decorative vehicle animation.

## Core Principles

### 1. Freeform Road Design

The player should be able to build roads without a fixed grid. The design should accommodate curved roads, arbitrary junction layouts, and future lane-level traffic configuration.

The exact construction interaction, spline representation, road surface generation, connection rules, and junction modeling are **not defined here**. They must be decided separately for the new road architecture.

### 2. Real Traffic Behavior

Vehicles must follow valid routes through connected infrastructure and respond to applicable traffic rules, signals, restrictions, and inaccessible paths. Disconnected routes must remain unavailable rather than being visually approximated.

Movement, routing, and network correctness should be independently testable.

### 3. Road Form and Connectivity Are Distinct

Road geometry describes visible shapes and surfaces. The road network, lane graph, and routing describe connectivity and permissible movement. These concerns should remain conceptually separate.

This principle does **not** prescribe the old implementation's graph structure or geometry pipeline.

### 4. Technical Prototype First

The near-term focus is a working browser-based 3D prototype and credible traffic behavior. A long-term technical target is approximately 500 simultaneously active vehicles at around 60 FPS on the reference development machine. This is a target to measure, not a guarantee.

The game should remain responsive, and architectural choices should avoid tying per-vehicle simulation updates to React rendering.

### 5. Calm Play Without Pressure

Traffitect is a meditative simulator of a road service, not a race against time.
The player can experiment freely and continue after reaching goals.

Goals give a direction, but they do not end the game or cause failure.
Simulated time is informative and must not limit the player.
New gameplay restrictions require explicit approval before implementation.

### 6. Realistic Roads in a Miniature World

Roads and traffic control stay realistic and readable.
The world around them is a calm, stylized miniature.
[Visual Style](./visual-style.md) defines colours, light, and models.

## Planned Direction: Road Service

The player is planned to lead a road service with a transport depot, road crews,
and temporary construction camps.
Road works would then take simulated time and become part of the traffic that the
player observes.
This duration describes how work progresses; it is not a deadline.

A basic [depot](../features/road-service-depot.md) can be placed on the map, and
its service car can stand in a work zone beside a road.
The rest is not implemented, and its details are not decided.

## Out of Scope Until Separately Approved

Full city growth or zoning, broader construction gameplay, accounts, backend services, and cloud saves are possible future directions, not commitments or current implementation requirements.

## Open Design Questions

The next design phase must define, based on new requirements:

- How roads are drawn and edited, including the role of splines.
- How road segments connect and how intersections are formed.
- How visible road surfaces are generated without gaps or overlaps.
- How lanes, turn movements, and routes derive from the approved road model.
- Which player interactions and validation scenarios are necessary for the first playable prototype.

Do not inherit answers to these questions from previous experimental branches without explicit review and approval.

## Document Boundaries

This concept captures the shared intent from the `experiment/clipper2` branch's project and architectural rules. It does not copy the separate `experiment/traffic-mvp` game-design concept, and it does not replace `AGENTS.md` as the source of agent instructions.
