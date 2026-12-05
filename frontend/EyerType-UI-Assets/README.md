# EyerType liquid glass asset pack

Copy `public/eyertype-assets/` into the existing project’s public directory, preserving existing files. Keep `design-references/` and `design-system/` at the project root for the coding agent. If the app does not use a public directory, adapt asset imports to the framework.

## Usage
- `backgrounds/light.svg`, `dark.svg`: primary light/dark backgrounds. Violet variants for optional IELTS or secondary sections.
- `illustrations/hero-keyboard.svg`, `typing-keys.webp`: landing, dashboard, typing test.
- `illustrations/ielts-book.webp`: IELTS Coming Soon card or modal.
- `illustrations/learn-keyboard.webp`: Learn and lessons.
- `illustrations/leaderboard-trophy.webp`: leaderboard and achievements.
- `illustrations/settings-gear.webp`: settings.
- `illustrations/profile-achievement.webp`: profile and achievements.
- `illustrations/eyertype-logo.svg`: proposed logo only; keep your existing logo if one exists.

All eight original page concepts are included as design references. They are screenshots, not source components. The six WebP illustrations are newly generated transparent assets, not pixel-identical extracted layers. The keyboard hero and backgrounds are original scalable SVG approximations. The asset board is reference only, not a production sprite sheet.

Use HTML/CSS and the existing icon library for navigation, cards, buttons, charts, keyboard controls, text and all interactive components. Do not render page screenshots as the actual UI. Keep existing backend/auth/routing/test logic intact. Use mockup numbers only as visual references, never as actual data. IELTS must show Coming Soon on click. Preserve existing routes and inspect the repository for pages not covered by these concepts. Avoid expensive blur on every card and avoid distortion over active typing text.
