# How it works

How the heads, the workspace and sync fit together.

![Architecture](../img/arch.svg)

## Heads

A conflict happens when a write is stale.

### Data head

```ts
const x: number = 1; // comment
```

```mermaid
sequenceDiagram
    Editor->>Store: didChange
```
