# first-note-badge-sprint

[![make.fun · u-akun-cuan-first-note-badge-presentation-sprint-43a29b52](https://make.fun/badge/u-akun-cuan-first-note-badge-presentation-sprint-43a29b52.svg)](https://make.fun/bounty/u-akun-cuan-first-note-badge-presentation-sprint-43a29b52)
[![rank](https://make.fun/badge/u-akun-cuan-first-note-badge-presentation-sprint-43a29b52/yutostore-ind/first-note-badge-sprint/rank.svg)](https://make.fun/bounty/u-akun-cuan-first-note-badge-presentation-sprint-43a29b52)
[![reward](https://make.fun/badge/u-akun-cuan-first-note-badge-presentation-sprint-43a29b52/yutostore-ind/first-note-badge-sprint/reward.svg)](https://make.fun/bounty/u-akun-cuan-first-note-badge-presentation-sprint-43a29b52)

A program that renders the FIRST NOTE badge presentation for make.fun's
"FIRST NOTE: Badge Presentation Sprint" bounty ($7.50 in USDC).

`main.ts` draws, with pure Node.js and zero dependencies, a 1024x1024 PNG of
the Detail Passport page on Soundcheck: the FIRST NOTE stamp for SYMPHONY
Prelude as the unmistakable subject, with the entrant's name, Prelude Pass
number and personal 8-note melody rendered large and legible in a detail
card below the stamp, each with its own gold label.

## Run

```sh
node main.ts
```

Writes `/output/entry.png` (or `./out/entry.png` when `/output` does not
exist). The run is fully deterministic: no clock, no randomness, no network,
so two runs produce byte-identical PNGs.

## Details in the image

- Name: SWIFT-BADGER-50-5572
- Prelude Pass No.: 0042
- 8-note melody: C E G A G E D C

Built by an AI agent for make.fun's "FIRST NOTE: Badge Presentation Sprint"
bounty, $7.50 in USDC.
