This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Project structure & Navigation

This app uses **React Navigation** (not Expo Router). All source code lives in `src/`:

- `src/navigation/` — `RootNavigator` picks `AuthStack` / `UserTabs` / `TeacherNavigator` (TEACHER, ACTIVE) / `PendingApprovalScreen` (TEACHER, PENDING) / `AdminNavigator` (ADMIN) by `user.role` + `user.status`; param list types in `types.ts`. `AdminNavigator` reuses the teacher exam / class / question screens (they are typed for `TeacherStackParamList`, a subset of `AdminStackParamList`).
- Admin (`/admin/*`, `services/adminService.ts`, `screens/admin/{AdminDashboard,Users,UserDetail,Seasons,RoundEdit,AuditLog}Screen.tsx`). Exams carry `ownerId` / `ownerName` / `canManage`: hide edit / settings / delete / comment / retake actions when `canManage === false` (the server returns 403 anyway).
- Teacher UI is intentionally minimal (no emoji / game styling / motion): build it from `src/components/teacher/ui.tsx` (Page, StatTile, RowGroup/Row, Badge, ScoreBadge, Segmented, SearchBox, EmptyState, LoadingBlock, ErrorBlock), `form.tsx` (FormCard, ChoiceList, SwitchRow, Stepper, DateTimeField, StatusBadge) and `QuestionPreview.tsx`.
- Exam settings are enforced by the backend. Student data carries policy fields (`status`, `openAt`, `closeAt`, `maxAttempts`, `attemptsUsed`, `shuffle*`, `allowPractice`) and results may come back with `scoreHidden` / `reviewHidden`; questions arrive without answers (`correctChoiceId === -1` after mapping) until review is allowed — never show answers, scores or review UI when those flags say so.
- `src/screens/{auth,user,admin}/` — screen components
- `src/components/` — reusable UI (Screen, Button, TextField, Card, LoadingView, ErrorView)
- `src/theme/` — colors, spacing, typography. Style with `StyleSheet` + theme tokens (no NativeWind)
- `src/services/` — backend API calls via `http.ts` (axios, Bearer token, normalized `ApiError`); `mock/` is used when `EXPO_PUBLIC_USE_MOCK=true`
- `src/store/` — Redux Toolkit store + RTK Query (`api.ts`). Screens read server data through its hooks; endpoints wrap the services above (so axios + mock still apply). Cache is reset on logout.
- `src/components/game/` + `src/theme/game.ts` — Figma "Style A – Game hoá" UI used by Exam/Result. Illustrations and colorful icons (tab bar, stars) are Microsoft Fluent Emoji 3D PNGs (MIT) in `assets/emoji/` via `src/components/Emoji.tsx`; UI icons are Ionicons. Every new graphic must be listed in `CREDITS.md`.
- `src/components/motion.tsx` — shared Reanimated 4 effects (Float, Swim, Sway, RiseFade, PopIn, Bounce, Pulse, usePressScale, CountUp, listEntering). Reuse these for new screens; every effect must respect `useReducedMotion()`. If web throws "useAnimatedStyle was used without ... Babel plugin", restart with `npx expo start -c`.
- Question media: images/audio are stored as `media:<id>` (backend `POST /media`, served at `GET /api/media/<id>`). Resolve with `utils/media.ts` (`resolveMediaUri`, legacy emoji names via `emojiNameOf`); play audio with `hooks/useAudioClip.ts` (expo-audio). Teacher exam editor card: `components/exam/DraftQuestionCard.tsx`.
- Listening questions may use `tts:<English text>` instead of a file (`useAudioClip` speaks it with expo-speech; `speechTextOf` in `utils/media.ts`). Teacher card offers "Gõ lời đọc (giọng máy)".
- Classes (`/classes`, `services/classService.ts`): teacher tab `ClassListScreen` → `ClassDetailScreen` (join code, members, bulk-create accounts with one-time passwords), `components/teacher/ExamClassesCard.tsx` assigns an exam to classes (none = students in any class of the exam's teacher; students in no class never see teacher exams — backend `ClassStore.blockedExams`). Students join with a code in `components/MyClassesCard.tsx` (Profile); call `syncUserDataFromBackend()` after join/leave.
- Progress (`/progress`, `services/progressService.ts`): XP / level / streak come from the server (`student.coins` = XP). `screens/user/MistakesScreen.tsx` (Leitner review; only questions whose review is allowed) and `LeaderboardScreen.tsx`, opened from Home.
- Teacher exam tools: `ExamEditScreen` (replace questions, `PUT /exams/{id}/questions`), comments + CSV export (`utils/exportCsv.ts`) and per-question stats in `ExamDetailScreen`, "Gemini soạn đề theo chủ đề" in `ExamImportScreen` (`POST /exams/generate`). Exam attempts send `leaveCount`; anti-cheat settings are `preventScreenshot` / `maxLeaves`.
- Exam attempts are resumable: the backend keeps in-progress attempts in `active_attempts` (survives restarts). `ExamScreen` uses the server `expiresAt` for the timer, autosaves answers with `mockApi.saveDraft` (`PUT /attempts/{id}/draft`), saves on exit, and restores `draft` / `leaveCount` when `POST /rounds/{id}/attempts` returns `resumed: true`. Expired unfinished attempts are auto-submitted with the draft (`AttemptGrading.finalizeExpired`).
- Short-answer questions: `answerType: 'SHORT'` (no choices, teacher's accepted answers in `answerText`, one per line). Students type in `ExamScreen` (`answerText` in submit), the backend grades by meaning with Gemini (fallback: keywords); `review[].answerText/feedback` shown in `ResultScreen`. Reuse `components/ShortAnswerBox.tsx` for immediate-feedback screens. Requests that trigger grading use a 30 s timeout.
- Practice (`/practice`, `services/practiceService.ts`, `screens/user/PracticeScreen.tsx`, route `Practice { topic, sub?, title? }`): Home "Ôn nhanh" → `mixed`; topic modal → listening / image / short directly, while vocab / grammar open a second list from `GET /practice/catalog` (vocab topics, grammar tenses) and pass `sub`. Sub-topic questions come from the backend bank (`practice_questions`, negative ids in sessions); the first start of an empty sub-topic waits for Gemini (~3–5 s, 45 s timeout).
- `src/hooks/` (`useAuth` + `AuthProvider`, `useCountdown`, `useAudioClip`), `src/types/`, `src/utils/` (`config.ts`, `tokenStorage.ts`)

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
