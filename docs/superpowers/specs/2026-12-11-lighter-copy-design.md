# Lighter Admin Copy

**Approved:** 2026-12-11 (вариант 2)

## Intent
Сделать экран A-Project Admin менее нагруженным текстом.

## Goals
- Убрать поясняющие абзацы с основного экрана
- Оставить понятные короткие labels / placeholders / кнопки

## Non-goals
- Менять логику publish / catalog / CDN
- Перестраивать layout
- Новый onboarding UI

## Approaches
1. Мягко укоротить — отклонено
2. Жёстко убрать пояснения — **выбрано**
3. Спрятать в `?` — отклонено

## Design
- Баннер: одна короткая строка
- Без brand subtitle и setup hint
- Короткие labels (CurseForge key без простыни)
- Source / dropzone: только заголовок + controls
- Empty states: минимальные
- Кнопки без нумерации
- Длинные пояснения — только в «Дополнительно» / README
