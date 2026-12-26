<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=gradient&customColorList=6,11,20&height=220&section=header&text=PLAYRIDGE&fontSize=80&fontAlignY=38&desc=Play%20at%20the%20Top&descAlignY=58&descSize=24&animation=fadeIn" width="100%" />

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=22&duration=2600&pause=900&color=38BDF8&center=true&vCenter=true&width=640&lines=3D+Browser+Arcade+Platform;4+Original+Mini+Games;Adaptive+AI+Opponents;Server-Verified+Leaderboards" alt="Playridge" />

<br/>

![Next.js](https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-DD2C00?style=for-the-badge&logo=firebase&logoColor=white)
![TensorFlow.js](https://img.shields.io/badge/TensorFlow.js-FF6F00?style=for-the-badge&logo=tensorflow&logoColor=white)

<br/>

![Status](https://img.shields.io/badge/status-active-success?style=flat-square)
![Platform](https://img.shields.io/badge/platform-web%20%7C%20mobile-blue?style=flat-square)
![Games](https://img.shields.io/badge/games-4-orange?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)

**A 3D browser arcade platform with four original mini games — no install,
no downloads, just open and play.**

</div>

---

## 🎮 Games

| Game | Genre | Description |
| --- | --- | --- |
| 👻 **Ghost Escape** | Endless Runner | Outrun the ghost through a haunted 3D stage, leap the gaps and reach the glowing gate |
| 🩴 **Slipper Dodge** | Endless Runner | Steer through street districts, dodge carts and hurdles, and time every gate perfectly |
| 🛺 **Rickshaw Rush** | Arcade Racer | Drive an auto rickshaw from Marine Drive to the Night Market, weaving through traffic |
| 🏠 **Hostel Heist** | Stealth | Sneak past wardens floor by floor, grab every snack and reach the exit |

## ✨ Features

- 🎲 **3D gameplay in the browser** — Three.js rendering with WebGL 2, touch,
  keyboard and mouse controls
- 🛡️ **Server-side score verification** — the server replays recorded player
  inputs against its own simulation, so leaderboard scores cannot be faked
- 🤖 **Adaptive AI opponents** — an online classifier (TensorFlow.js) learns
  each player's movement patterns during play and adjusts opponent behaviour
  in real time
- 📅 **Daily Challenge** — a new objective every day, with coin rewards and
  unlockable content
- 🏆 **Accounts and leaderboards** — optional Google sign-in via Firebase
  Auth, verified global rankings in Firestore, guest play with local progress
- 🔗 **Challenge links** — share a score card and challenge friends to beat it
- 🔊 **No ads, no trackers** — gameplay audio generated with the Web Audio API

## 🛠️ Tech Stack

<div align="center">

<img src="https://skillicons.dev/icons?i=nextjs,react,ts,threejs,tailwind,firebase,tensorflow,nodejs,vercel,git,github,vscode" alt="Tech stack" />

</div>

| Layer | Technology |
| --- | --- |
| Framework | Next.js (App Router) + React |
| Language | TypeScript (strict mode) |
| 3D Engine | Three.js / WebGL 2 |
| Styling | Tailwind CSS |
| AI | TensorFlow.js (in-browser, Web Worker) |
| Backend | Next.js API routes, Firebase Auth + Firestore |
| Testing | Node test suites for scoring, input replay and gameplay |

## 🚀 Run Locally

Requirements: **Node.js 24.12 or newer** (24.x line) and npm.

~~~bash
# Clone the repository
git clone https://github.com/Vikashsingh03/playridge.git
cd playridge

# Install dependencies
npm ci

# Start the development server
npm run dev
~~~

Open **http://localhost:3000** — guest play works without any configuration.
To enable Google sign-in and global leaderboards, copy `.env.example` to
`.env.local` and fill in your Firebase web app settings.

## ✅ Checks

~~~bash
npm test          # scoring, input replay and gameplay logic
npm run typecheck # strict TypeScript check
npm run build     # production build
~~~

## 🗺️ Roadmap

- [ ] Installable PWA with offline support
- [ ] Android release on the Google Play Store
- [ ] Achievements, badges and streaks
- [ ] More original games

## 👨‍💻 Author

<div align="center">

**Vikash Kumar Singh**

[![GitHub](https://img.shields.io/badge/GitHub-Vikashsingh03-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Vikashsingh03)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Connect-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/vikash8862/)

</div>

---

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=gradient&customColorList=6,11,20&height=120&section=footer" width="100%" />

**Playridge — Play at the Top** 🏔️

</div>
