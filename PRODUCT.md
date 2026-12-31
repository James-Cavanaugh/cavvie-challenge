# Product

## Register

product

## Users

A small, invite-only circle of family members and friends (roughly 6–15 people) who are holding each other accountable to lose weight, exercise, and stretch. Ages span teenagers to grandparents. Fitness levels range from first-time gym-goers and daily walkers to experienced lifters. Technical comfort ranges from "uses three apps total" to "lives on their phone".

Context of use:
- **Mostly on a phone, mostly in short bursts.** Between sets at the gym, at the kitchen counter before eating, on the couch at night catching up on what everyone did.
- **Often one-handed and distracted.** Sweaty hands, a plate in the other hand, a kid asking for something.
- **Desktop is secondary but real.** Someone reviewing their month on a laptop, or planning the week's workouts.

Jobs to be done:
1. Log what I did (workout, stretch, meal, weight, daily calories) in seconds, not minutes.
2. See what everyone else did today and cheer them on.
3. See that I'm actually making progress, so I keep showing up.
4. Talk with the group, and point at a specific post or person while doing it.

## Product Purpose

Cavvie Challenge is a private fitness and accountability social network. It combines a community activity feed, fast structured logging, personal progress tracking, and a group chat in one place that belongs to the group, not to a public platform.

Success looks like: everyone in the group logs something most days, reacts to each other's posts, and can point to a chart that went the right direction this month. The product rewards **showing up** more than it rewards being the strongest or the fastest.

## Brand Personality

**Welcoming, energetic, on-your-side.**

- Voice is a supportive teammate, never a drill sergeant and never a wellness brochure. Short, plain, warm. "Nice work, Rosa" beats "Achievement unlocked: Consistency Tier II".
- Energy comes from motion, color, and momentum (streaks, progress, reactions), not from shouting typography.
- Celebrations are real but proportionate. A first stretching session matters as much as a deadlift PR.
- Nobody should feel judged. Private numbers (weight, calories) stay private by choice, and the interface never shames a missed day.

## Anti-references

- **Generic AI dashboard aesthetic:** hero metric tiles with tiny labels, identical card grids, nested cards, gradient accents, purple-on-dark glow.
- **Corporate SaaS chrome:** oversized page headings, airy marketing whitespace, tracked uppercase eyebrows over every section.
- **Copying the references' identities:** no Strava orange-on-black, no Hevy blue-on-white, no Apple Fitness triple-ring artwork, no GitHub green heatmap. Patterns are borrowed, identity is our own.
- **Hardcore gym-bro aesthetic:** aggressive condensed all-caps, black-and-red intensity, "no excuses" voice. It excludes the grandparents and beginners this is for.
- **Calorie-shaming diet apps:** red warnings for going over, guilt copy, scales front and center.

## Design Principles

1. **Logging is the product.** Every screen has a fast route to log. The common case (repeat yesterday's workout, a saved meal, today's weight) takes one or two taps. Depth (sets, reps, custom exercises) is there but never in the way.
2. **Show up, get seen.** Every log becomes a post people can react to. Consistency is the most visible and most rewarded metric across the app.
3. **Familiar over clever.** Use the patterns people already know from the apps they use (bottom tabs, set tables, feeds, chat bubbles). Big targets, plain labels, no invented controls.
4. **Your numbers, your call.** Public by default for activities, private by choice for body metrics. Privacy state is always visible where the number is.
5. **Built for the group, not the crowd.** No follower counts, no leaderboards that crush beginners. Names, faces, and inside jokes over metrics for strangers.

## Accessibility & Inclusion

- WCAG 2.2 AA minimum: 4.5:1 body text contrast, 3:1 for large text and UI component boundaries, visible focus on every interactive element.
- Touch targets at least 44×44px; primary logging actions at least 48px tall.
- Base text 16px; no essential text below 12px. Respects browser zoom and does not disable pinch zoom.
- Category meaning is never carried by color alone: every category pairs color with an icon and a label.
- `prefers-reduced-motion` honored everywhere: celebrations and transitions fall back to instant state changes.
- Plain-language copy suitable for older and less technical users. Emoji is content (reactions, muscle hints), never the only label.
