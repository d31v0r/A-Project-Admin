# Lighter Admin Copy Implementation Plan

> **For agentic workers:** Native execution in-session. Commits запрещены user rule.

**Goal:** Убрать поясняющий копирайт с основного экрана админки.

**Architecture:** Правки только в `index.html` (+ точечно CSS/README). Логика `app.js` не меняется, кроме если empty-state текст задан в HTML.

**Tech Stack:** static HTML/CSS

**Spec:** `docs/superpowers/specs/2026-12-11-lighter-copy-design.md`

## Global Constraints
- Не трогать publish/CDN логику
- Не коммитить / не пушить
- Не писать комментарии в код без запроса

## Review Focus
- Кнопки и поля остаются подписанными
- Empty-state элементы с id не удалять (JS их ищет)
- Advanced может держать одну короткую заметку про Forge

---

### Task 1: Trim HTML copy

**Files:**
- Modify: `index.html`
- Modify: `styles.css` (если нужно после удаления `.hint` на setup)
- Modify: `README.md` (одна строка про то, что сайт ничего не публикует — если убрали с UI)

- [x] **Step 1:** Применить копирайт по спеке в `index.html`
- [x] **Step 2:** Убрать мёртвые CSS-правила только если классы исчезли
- [x] **Step 3:** Визуально сверить структуру id для JS (`empty-*`, кнопки, inputs)
