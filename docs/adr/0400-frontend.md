# ADR-0400: Frontend

- **Status:** Accepted
- **Decides:** The framework, the rendering strategy, data access from components, and the boundary at which a client component starts.

## Context

The App Router renders on the server by default, and client interactivity is the opt-in. A reversed default brings back the fetch and loading-state layer that server components remove. The reversal happens by accident: one `useState` at the top of a tree converts the whole subtree.

## Decision drivers

1. **Little client code.** The browser gets only the code that needs browser state.
2. **One path to data.** A page reads data through the services, with no second API layer of its own.
3. **One styling system.** No stylesheet architecture to invent.
4. **Safe changes.** A change by a person or an agent keeps authorization, validation, and locale correct.

## Considered options

### Framework

Our own trial built one small app three times in each framework. A new agent then changed each app. Hidden checks tested authorization, validation, conflicts, locales, and pages with JavaScript off. The rules for the decision were written before the trial. All twelve results passed every check, and apps with planted faults failed. Three runs for each framework cannot show a small difference.

| Option | 1 Little client code | 2 One path to data | 4 Safe changes | Verdict |
| --- | --- | --- | --- | --- |
| TanStack Start | Client-first. A loader also runs in the browser | No. A page reaches a service only through a server function | No large difference in the trial | Rejected on drivers 1 and 2. The trial gave no reason to accept them |
| **Next.js with the App Router** | **Yes. Server components are the default** | **Yes. A component calls a service** | **No large difference in the trial** | **Chosen** |

Sources:

- [Next.js App Router](https://nextjs.org/docs/app), [TanStack Start](https://tanstack.com/start/latest).
- The trial is our own. It has no public source.

### Rendering and data

| Option | 1 Little client code | 2 One path to data | Verdict |
| --- | --- | --- | --- |
| A client app that fetches a JSON API | No | No. A second API layer for the app's own pages | Rejected |
| The Pages Router with `getServerSideProps` | Every page ships its components to the client | Yes | Rejected on driver 1 |
| **Server components by default, and server actions for mutations** | **Yes** | **Yes. A component calls a service** | **Chosen** |

Sources:

- [Next.js server and client components](https://nextjs.org/docs/app/getting-started/server-and-client-components), [server actions](https://nextjs.org/docs/app/getting-started/updating-data).

### Styling

| Option | 3 One system | Verdict |
| --- | --- | --- |
| CSS-in-JS | A runtime cost, and it conflicts with server components | Rejected |
| CSS Modules | One file per component, with names to invent | Rejected on driver 3 |
| **Tailwind** | **Utility classes, with no stylesheet architecture** | **Chosen** |

Sources:

- [Tailwind CSS](https://tailwindcss.com/docs).

## Decision

Components are server components. `"use client"` marks the smallest subtree that needs browser state. It sits as deep in the tree as the interactivity allows.

A server component reads data by a call to a service in `src/server/services/`. It does not fetch its own routes over HTTP.

Mutations are server actions. A server action calls a service, which validates through `src/server/domain/` and then persists.

Styling is Tailwind utility classes. There is no CSS-in-JS and no second stylesheet architecture.

## Consequences

A deep `"use client"` means prop drilling where a context provider near the root would be shorter. This is the accepted trade: a shallow provider converts its subtree to client rendering.

Each clean build gives the server actions new IDs. So a form that was open during a release can fail to submit until the reader reloads the page. This is accepted: a fixed key would put a secret in the Nix store.

## Rules

- A component is a server component unless it needs browser state or an event handler.
- `"use client"` marks the smallest subtree that requires it.
- A server component reads data by a call to a service in `src/server/services/`, never by a fetch of its own routes.
- A mutation is a server action that calls a service. The service validates through `src/server/domain/` before it persists.
- Styling is Tailwind utility classes.
- Every response carries the security headers of `next.config.ts`: a same-origin CSP, HSTS, `nosniff`, a referrer policy, and no framing.
