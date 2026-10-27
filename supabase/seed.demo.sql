-- T-037 — local demo dataset (Session 8, Lane A).
--
-- DEMO ONLY. This file is intentionally NOT listed in supabase/config.toml
-- `db.seed.sql_paths`: `supabase db reset` and CI stay hermetic. It is applied
-- explicitly by `bun scripts/demo/setup-demo.ts` (and therefore by the
-- one-command `pnpm demo` workflow owned by Lane C).
--
-- Design authority:
--   * docs/tickets/HANDOFF-S8-2026-10-19.md §3 — the demo dataset contract.
--   * docs/tickets/T-037-demo-environment.md — demo-only fixtures, clearly
--     fictional copy, generated assets, demo auth users.
--   * docs/TESTING.md §6 — fixtures are fictional and contain no personal
--     data or production credentials.
--   * docs/architecture.md §3/§6 — demo data lives in the same schema and RLS
--     boundary as production; this file runs as the migration superuser only
--     so it can populate content before the admin UI exists.
--   * docs/tickets/DECISIONS.md D-12 (documents may be files or in-app text),
--     D-17 (admin claim is `app_metadata.role = "admin"`).
--
-- IDEMPOTENCY
-- -----------
-- Every row has a fixed UUID. Demo-only rows use `on conflict (id) do nothing`.
-- Rows shared with the base seed (`00000000-…`) are loaded with
-- `on conflict (id) do update … where (old columns) is distinct from (new)`;
-- the WHERE keeps a second run from touching `updated_at` via the trigger.
-- Base-seed fixture rows are left in place, so re-applying `supabase/seed.sql`
-- after this file remains a no-op too. Net effect: applying this file twice is
-- a no-op, and the base-seed idempotency gate stays green in the demo state.
--
-- UUID NAMESPACE
-- --------------
-- Base seed: 00000000-0000-4000-8000-000000000NNN
-- Demo seed: 10000000-0000-4000-8000-000000000NNN
--
-- Reused base rows keep their 000… ids so the base seed remains idempotent in
-- a base-only database. Everything new is in the 100… namespace.

-- ===========================================================================
-- Site pages: home (new; fills the empty mission) + about (base row, demo PL/UK)
-- ===========================================================================

insert into public.site_pages (id, page_key, status, sort_order, published_at, created_at, updated_at)
values (
  '10000000-0000-4000-8000-000000000001', 'home', 'published', 0,
  '2026-10-19T08:00:00Z', '2026-10-19T08:00:00Z', '2026-10-19T08:00:00Z'
)
on conflict (id) do nothing;

insert into public.site_page_translations (
  id, page_id, locale, title, body, meta_description, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000001', 'en', 'Home — demo preview',
    $demo_home_en$## Demo preview

This is **fictional demo content** for the local design environment. It is not the organization's real mission or history.

## Mission

A fictional demo mission: culture, education, and community across borders.

[Read the demo About page](/en/about) to see longer fixture copy.$demo_home_en$,
    'Fictional home page used only by the local demo environment.', false,
    '2026-10-19T08:00:00Z', '2026-10-19T08:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000001', 'pl', 'Strona główna — podgląd demo',
    $demo_home_pl$## Podgląd demonstracyjny

To **fikcyjna treść demonstracyjna** dla lokalnego środowiska projektowego. Nie jest to prawdziwa misja ani historia organizacji.

## Misja

Fikcyjna misja demonstracyjna: kultura, edukacja i społeczność ponad granicami.

[Zobacz demonstracyjną stronę „O nas”](/pl/about), aby przeczytać dłuższy tekst przykładowy.$demo_home_pl$,
    'Fikcyjna strona główna używana wyłącznie w lokalnym środowisku demonstracyjnym.', false,
    '2026-10-19T08:00:00Z', '2026-10-19T08:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000001', 'uk', 'Головна — демонстраційний перегляд',
    $demo_home_uk$## Демонстраційний перегляд

Це **вигаданий демонстраційний вміст** для локального середовища проєктування. Це не справжня місія чи історія організації.

## Місія

Вигадана демонстраційна місія: культура, освіта та спільнота поза кордонами.

[Переглянути демонстраційну сторінку «Про нас»](/uk/about), щоб побачити довший приклад тексту.$demo_home_uk$,
    'Вигадана головна сторінка, що використовується лише в локальному демонстраційному середовищі.', false,
    '2026-10-19T08:00:00Z', '2026-10-19T08:00:00Z'
  )
on conflict (id) do nothing;

-- The base seed's About row stays the verified EN copy. Demo fills the two
-- partial locales so every locale has a readable About page during design work.
insert into public.site_page_translations (
  id, page_id, locale, title, body, meta_description, needs_review, created_at, updated_at
)
values
  (
    '00000000-0000-4000-8000-000000000103',
    '00000000-0000-4000-8000-000000000101', 'pl', 'O nas',
    $demo_about_pl$## Wersja demonstracyjna

To **fikcyjny tekst demonstracyjny** używany wyłącznie w lokalnym środowisku projektowym. Prawdziwa treść strony „O nas” zostanie dodana przez panel administracyjny.

## Wartości demo

- Tożsamość
- Edukacja
- Wsparcie
- Społeczność$demo_about_pl$,
    'Fikcyjna strona „O nas” używana wyłącznie w lokalnym środowisku demonstracyjnym.', false,
    '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
  ),
  (
    '00000000-0000-4000-8000-000000000104',
    '00000000-0000-4000-8000-000000000101', 'uk', 'Про нас',
    $demo_about_uk$## Демонстраційна версія

Це **вигаданий демонстраційний текст**, що використовується лише в локальному середовищі проєктування. Справжній вміст сторінки «Про нас» буде додано через адміністративну панель.

## Демонстраційні цінності

- Ідентичність
- Освіта
- Підтримка
- Спільнота$demo_about_uk$,
    'Вигадана сторінка «Про нас», що використовується лише в локальному демонстраційному середовищі.', false,
    '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
  )
on conflict (id) do update
  set locale = excluded.locale,
      title = excluded.title,
      body = excluded.body,
      meta_description = excluded.meta_description,
      needs_review = excluded.needs_review
where (
  public.site_page_translations.locale,
  public.site_page_translations.title,
  public.site_page_translations.body,
  public.site_page_translations.meta_description,
  public.site_page_translations.needs_review
) is distinct from (
  excluded.locale,
  excluded.title,
  excluded.body,
  excluded.meta_description,
  excluded.needs_review
);

-- ===========================================================================
-- Projects: 14 total = 2 reused base fixtures + 12 new demo fixtures
-- Published (12): ranks 1–6 featured (dense set); one missing PL/UK
-- translation (demo-fallback-story) exercises the locale fallback.
-- Draft (1) and archived (1) exercise the lifecycle and hidden states.
-- ===========================================================================

-- P1 — published, featured rank 1 (reuses base project …201)
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '00000000-0000-4000-8000-000000000201', 'demo-cultural-bridge', 'published', 1,
  'demo/projects/demo-cultural-bridge-cover.png',
  '2026-01-10', '2026-03-20', '2026-01-05T12:00:00Z',
  '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
)
on conflict (id) do update
  set slug = excluded.slug,
      status = excluded.status,
      featured_rank = excluded.featured_rank,
      cover_path = excluded.cover_path,
      start_date = excluded.start_date,
      end_date = excluded.end_date,
      published_at = excluded.published_at
where (
  public.projects.slug,
  public.projects.status,
  public.projects.featured_rank,
  public.projects.cover_path,
  public.projects.start_date,
  public.projects.end_date,
  public.projects.published_at
) is distinct from (
  excluded.slug,
  excluded.status,
  excluded.featured_rank,
  excluded.cover_path,
  excluded.start_date,
  excluded.end_date,
  excluded.published_at
);

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '00000000-0000-4000-8000-000000000211',
    '00000000-0000-4000-8000-000000000201', 'en',
    'Cultural Bridge Workshop (Fictional Demo)',
    'A fictional workshop summary for the local demo environment.',
    $demo_p1_en$## Demo project

This is fictional demo content used only for local design testing.

- Cross-border cultural exchange
- Non-formal education
- Community support$demo_p1_en$, false,
    '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
  ),
  (
    '00000000-0000-4000-8000-000000000212',
    '00000000-0000-4000-8000-000000000201', 'pl', 'Warsztat mostów kulturowych (fikcyjna wersja demo)',
    'Fikcyjne podsumowanie warsztatu dla lokalnego środowiska demonstracyjnego.',
    $demo_p1_pl$## Projekt demonstracyjny

To fikcyjna treść używana wyłącznie do lokalnego testowania projektu.

- Międzykulturowa wymiana
- Edukacja pozaformalna
- Wsparcie społeczności$demo_p1_pl$, false,
    '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
  ),
  (
    '00000000-0000-4000-8000-000000000213',
    '00000000-0000-4000-8000-000000000201', 'uk', 'Майстерня культурного мосту (фіктивна демоверсія)',
    'Фіктивний опис майстерні для локального демонстраційного середовища.',
    $demo_p1_uk$## Демонстраційний проєкт

Це вигаданий вміст, що використовується лише для локального тестування дизайну.

- Міжкультурний обмін
- Неформальна освіта
- Підтримка спільноти$demo_p1_uk$, false,
    '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
  )
on conflict (id) do update
  set locale = excluded.locale,
      title = excluded.title,
      summary = excluded.summary,
      body = excluded.body,
      needs_review = excluded.needs_review
where (
  public.project_translations.locale,
  public.project_translations.title,
  public.project_translations.summary,
  public.project_translations.body,
  public.project_translations.needs_review
) is distinct from (
  excluded.locale,
  excluded.title,
  excluded.summary,
  excluded.body,
  excluded.needs_review
);

-- P2 — published, featured rank 2, long PL/UK titles
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000210', 'demo-language-lab', 'published', 2,
  'demo/projects/demo-language-lab-cover.png',
  '2026-02-01', '2026-05-30', '2026-02-01T09:00:00Z',
  '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z'
)
on conflict (id) do nothing;

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002201',
    '10000000-0000-4000-8000-000000000210', 'en', 'Language Lab (Fictional Demo)',
    'A fictional language-lab summary for local design testing.',
    $demo_p2_en$## Demo project

A fictional language lab used to exercise the featured-project layout.

- Conversation circles
- Family learning
- Volunteer-led sessions$demo_p2_en$, false,
    '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002202',
    '10000000-0000-4000-8000-000000000210', 'pl', 'Laboratorium językowe dla rodzin — długa demonstracyjna nazwa projektu (fikcyjna)',
    'Fikcyjne podsumowanie laboratorium językowego dla lokalnego środowiska demonstracyjnego.',
    $demo_p2_pl$## Projekt demonstracyjny

Długi tytuł i opis służą sprawdzeniu zawijania tekstu w kartach i nagłówkach.

- Kręgi konwersacyjne
- Nauka rodzinna
- Zajęcia prowadzone przez wolontariuszy$demo_p2_pl$, false,
    '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002203',
    '10000000-0000-4000-8000-000000000210', 'uk', 'Мовна лабораторія для родин — довга демонстраційна назва проєкту (фіктивна)',
    'Фіктивний опис мовної лабораторії для локального демонстраційного середовища.',
    $demo_p2_uk$## Демонстраційний проєкт

Довга назва й опис перевіряють перенесення тексту в картках і заголовках.

- Розмовні кола
- Родинне навчання
- Заняття за участі волонтерів$demo_p2_uk$, false,
    '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z'
  )
on conflict (id) do nothing;

-- P3 — published, featured rank 5 (non-contiguous on purpose), long PL/UK titles
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000211', 'demo-memory-archive', 'published', 5,
  'demo/projects/demo-memory-archive-cover.png',
  '2026-03-01', null, '2026-03-01T09:00:00Z',
  '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z'
)
on conflict (id) do nothing;

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002211',
    '10000000-0000-4000-8000-000000000211', 'en', 'Memory Archive (Fictional Demo)',
    'A fictional documentation project summary.',
    $demo_p3_en$## Demo project

A fictional archive project used to prove non-contiguous featured ranks.

- Oral-history interviews
- Community mapping
- Digital preservation$demo_p3_en$, false,
    '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002212',
    '10000000-0000-4000-8000-000000000211', 'pl', 'Archiwum pamięci — wielojęzyczny projekt dokumentacyjny o bardzo długiej nazwie (fikcyjny)',
    'Fikcyjne podsumowanie projektu dokumentacyjnego.',
    $demo_p3_pl$## Projekt demonstracyjny

Fikcyjny projekt archiwalny sprawdzający porządek wyróżnionych pozycji.

- Wywiady historii mówionej
- Mapowanie społeczności
- Cyfrowe zabezpieczanie zbiorów$demo_p3_pl$, false,
    '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002213',
    '10000000-0000-4000-8000-000000000211', 'uk', 'Архів пам’яті — багатомовний документаційний проєкт із дуже довгою назвою (фіктивний)',
    'Фіктивний опис документаційного проєкту.',
    $demo_p3_uk$## Демонстраційний проєкт

Вигаданий архівний проєкт перевіряє порядок рекомендованих позицій.

- Інтерв’ю усної історії
- Картування спільноти
- Цифрове збереження$demo_p3_uk$, false,
    '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z'
  )
on conflict (id) do nothing;

-- P4 — published, not featured
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000212', 'demo-youth-media', 'published', null,
  'demo/projects/demo-youth-media-cover.png',
  '2026-04-01', '2026-06-15', '2026-04-01T09:00:00Z',
  '2026-04-01T09:00:00Z', '2026-04-01T09:00:00Z'
)
on conflict (id) do nothing;

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002221',
    '10000000-0000-4000-8000-000000000212', 'en', 'Youth Media Lab (Fictional Demo)',
    'A fictional media-literacy project summary.',
    $demo_p4_en$## Demo project

A fictional youth media project for the public listing.

- Media literacy
- Storytelling
- Peer editing$demo_p4_en$, false,
    '2026-04-01T09:00:00Z', '2026-04-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002222',
    '10000000-0000-4000-8000-000000000212', 'pl', 'Laboratorium mediów młodzieżowych (fikcyjna wersja demo)',
    'Fikcyjne podsumowanie projektu edukacji medialnej.',
    $demo_p4_pl$## Projekt demonstracyjny

Fikcyjny projekt młodzieżowy widoczny na publicznej liście.

- Edukacja medialna
- Opowiadanie historii
- Wzajemna redakcja$demo_p4_pl$, false,
    '2026-04-01T09:00:00Z', '2026-04-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002223',
    '10000000-0000-4000-8000-000000000212', 'uk', 'Лабораторія молодіжних медіа (фіктивна демоверсія)',
    'Фіктивний опис проєкту медіаосвіти.',
    $demo_p4_uk$## Демонстраційний проєкт

Вигаданий молодіжний проєкт у публічному переліку.

- Медіаграмотність
- Розповідання історій
- Взаємне редагування$demo_p4_uk$, false,
    '2026-04-01T09:00:00Z', '2026-04-01T09:00:00Z'
  )
on conflict (id) do nothing;

-- P5 — published, not featured
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000213', 'demo-eco-workshop', 'published', null,
  'demo/projects/demo-eco-workshop-cover.png',
  '2026-05-01', '2026-07-01', '2026-05-01T09:00:00Z',
  '2026-05-01T09:00:00Z', '2026-05-01T09:00:00Z'
)
on conflict (id) do nothing;

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002231',
    '10000000-0000-4000-8000-000000000213', 'en', 'Ecology Workshop (Fictional Demo)',
    'A fictional ecology workshop summary.',
    $demo_p5_en$## Demo project

A fictional ecology workshop for local design testing.

- Urban ecology
- Repair culture
- Community gardens$demo_p5_en$, false,
    '2026-05-01T09:00:00Z', '2026-05-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002232',
    '10000000-0000-4000-8000-000000000213', 'pl', 'Warsztat ekologiczny (fikcyjna wersja demo)',
    'Fikcyjne podsumowanie warsztatu ekologicznego.',
    $demo_p5_pl$## Projekt demonstracyjny

Fikcyjny warsztat ekologiczny dla lokalnego testowania projektu.

- Ekologia miejska
- Kultura naprawy
- Ogrody społecznościowe$demo_p5_pl$, false,
    '2026-05-01T09:00:00Z', '2026-05-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002233',
    '10000000-0000-4000-8000-000000000213', 'uk', 'Екологічна майстерня (фіктивна демоверсія)',
    'Фіктивний опис екологічної майстерні.',
    $demo_p5_uk$## Демонстраційний проєкт

Вигадана екологічна майстерня для локального тестування дизайну.

- Міська екологія
- Культура ремонту
- Громадські сади$demo_p5_uk$, false,
    '2026-05-01T09:00:00Z', '2026-05-01T09:00:00Z'
  )
on conflict (id) do nothing;

-- P6 — published with only an EN translation (PL/UK strict 404 path)
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000214', 'demo-fallback-story', 'published', null,
  'demo/projects/demo-fallback-story-cover.png',
  '2026-06-01', null, '2026-06-01T09:00:00Z',
  '2026-06-01T09:00:00Z', '2026-06-01T09:00:00Z'
)
on conflict (id) do nothing;

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000002241',
  '10000000-0000-4000-8000-000000000214', 'en', 'Fallback Story (Fictional Demo)',
  'A fictional project with no Polish or Ukrainian translation.',
  $demo_p6_en$## Demo project

This project intentionally has no PL/UK translation, so the public pages
exercise the documented English-fallback note.

- Fallback behaviour
- Missing translation state$demo_p6_en$, false,
  '2026-06-01T09:00:00Z', '2026-06-01T09:00:00Z'
)
on conflict (id) do nothing;

-- P7 — draft (reuses base project …202; must stay invisible to anon)
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '00000000-0000-4000-8000-000000000202', 'demo-draft-project', 'draft', null, null, null, null, null,
  '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
)
on conflict (id) do update
  set slug = excluded.slug,
      status = excluded.status,
      featured_rank = excluded.featured_rank,
      cover_path = excluded.cover_path,
      start_date = excluded.start_date,
      end_date = excluded.end_date,
      published_at = excluded.published_at
where (
  public.projects.slug,
  public.projects.status,
  public.projects.featured_rank,
  public.projects.cover_path,
  public.projects.start_date,
  public.projects.end_date,
  public.projects.published_at
) is distinct from (
  excluded.slug,
  excluded.status,
  excluded.featured_rank,
  excluded.cover_path,
  excluded.start_date,
  excluded.end_date,
  excluded.published_at
);

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values (
  '00000000-0000-4000-8000-000000000221',
  '00000000-0000-4000-8000-000000000202', 'en', 'Draft Project (Fictional Demo)',
  'Draft fixture kept out of public views.',
  $demo_p7_en$## Draft fixture

Fictional draft body used only by the local admin design work.$demo_p7_en$, false,
  '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
)
on conflict (id) do update
  set locale = excluded.locale,
      title = excluded.title,
      summary = excluded.summary,
      body = excluded.body,
      needs_review = excluded.needs_review
where (
  public.project_translations.locale,
  public.project_translations.title,
  public.project_translations.summary,
  public.project_translations.body,
  public.project_translations.needs_review
) is distinct from (
  excluded.locale,
  excluded.title,
  excluded.summary,
  excluded.body,
  excluded.needs_review
);

-- P8 — archived (never listed publicly)
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000215', 'demo-archived-project', 'archived', null, null,
  '2025-01-01', '2025-03-01', '2025-01-01T09:00:00Z',
  '2025-01-01T09:00:00Z', '2025-01-01T09:00:00Z'
)
on conflict (id) do nothing;

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002251',
    '10000000-0000-4000-8000-000000000215', 'en', 'Archived Project (Fictional Demo)',
    'A fictional archived project.',
    $demo_p8_en$## Archived demo project

This fictional project is archived and must not appear in public listings.$demo_p8_en$, false,
    '2025-01-01T09:00:00Z', '2025-01-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002252',
    '10000000-0000-4000-8000-000000000215', 'pl', 'Projekt zarchiwizowany (fikcyjna wersja demo)',
    'Fikcyjny projekt zarchiwizowany.',
    $demo_p8_pl$## Zarchiwizowany projekt demonstracyjny

Ten fikcyjny projekt jest zarchiwizowany i nie może pojawiać się na publicznych listach.$demo_p8_pl$, false,
    '2025-01-01T09:00:00Z', '2025-01-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002253',
    '10000000-0000-4000-8000-000000000215', 'uk', 'Архівний проєкт (фіктивна демоверсія)',
    'Фіктивний архівний проєкт.',
    $demo_p8_uk$## Архівний демонстраційний проєкт

Цей вигаданий проєкт архівовано, і він не повинен з’являтися в публічних переліках.$demo_p8_uk$, false,
    '2025-01-01T09:00:00Z', '2025-01-01T09:00:00Z'
  )
on conflict (id) do nothing;

-- ===========================================================================
-- Extra fixture projects (P9–P14): fictional, local-demo-only rows that give
-- the projects page, homepage carousel and page TOC more realistic volumes.
-- Featured ranks 3, 4 and 6 keep the featured set unique and dense (1–6).
-- ===========================================================================

-- P9 — published, featured rank 3
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000216', 'demo-community-workshops', 'published', 3,
  'demo/projects/demo-community-workshops-cover.png',
  '2026-02-15', '2026-06-30', '2026-02-10T09:00:00Z',
  '2026-02-10T09:00:00Z', '2026-02-10T09:00:00Z'
)
on conflict (id) do update
  set slug = excluded.slug,
      status = excluded.status,
      featured_rank = excluded.featured_rank,
      cover_path = excluded.cover_path,
      start_date = excluded.start_date,
      end_date = excluded.end_date,
      published_at = excluded.published_at
where (
  public.projects.slug,
  public.projects.status,
  public.projects.featured_rank,
  public.projects.cover_path,
  public.projects.start_date,
  public.projects.end_date,
  public.projects.published_at
) is distinct from (
  excluded.slug,
  excluded.status,
  excluded.featured_rank,
  excluded.cover_path,
  excluded.start_date,
  excluded.end_date,
  excluded.published_at
);

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002261',
    '10000000-0000-4000-8000-000000000216', 'en', 'Community Workshop Series (Fictional Demo)',
    'A fictional series of neighbourhood workshops for local layout testing.',
    $demo_p9_en$Residents meet twice a month to plan small, practical workshops: bicycle repairs, basic sewing and household budgeting. Each session is led by a volunteer with support from a local facilitator.

The series deliberately covers different skill levels so that newcomers and returning participants can join the same group. Materials are shared, and no prior experience is needed.

Participation is free in this fictional scenario, and session notes are published after each meeting so that people who could not attend can follow along.$demo_p9_en$, false,
    '2026-02-10T09:00:00Z', '2026-02-10T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002262',
    '10000000-0000-4000-8000-000000000216', 'pl', 'Cykl warsztatów sąsiedzkich (fikcyjna wersja demo)',
    'Fikcyjny cykl warsztatów sąsiedzkich do lokalnego testowania układu strony.',
    $demo_p9_pl$Mieszkańcy spotykają się dwa razy w miesiącu, aby planować niewielkie, praktyczne warsztaty: naprawę rowerów, podstawy szycia i domowe budżetowanie. Każde spotkanie prowadzi wolontariusz lub wolontariuszka przy wsparciu lokalnego koordynatora.

Cykl celowo obejmuje różne poziomy zaawansowania, dzięki czemu w jednej grupie mogą spotkać się osoby zaczynające i wracające do zajęć. Materiały są wspólne, a wcześniejsze doświadczenie nie jest wymagane.

Udział w tym fikcyjnym scenariuszu jest bezpłatny, a notatki ze spotkań publikujemy po każdym warsztacie, aby osoby nieobecne mogły śledzić przebieg zajęć.$demo_p9_pl$, false,
    '2026-02-10T09:00:00Z', '2026-02-10T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002263',
    '10000000-0000-4000-8000-000000000216', 'uk', 'Серія громадських майстерень (фіктивна демоверсія)',
    'Фіктивна серія сусідських майстерень для локальної перевірки макета.',
    $demo_p9_uk$Мешканці зустрічаються двічі на місяць, щоб планувати невеликі практичні майстерні: ремонт велосипедів, основи шиття та планування домашнього бюджету. Кожне заняття веде волонтер чи волонтерка за підтримки місцевого координатора.

Серія навмисно охоплює різні рівні підготовки, щоб новачки й ті, хто повертається до занять, могли працювати в одній групі. Матеріали спільні, а попередній досвід не потрібен.

У цьому вигаданому сценарії участь безкоштовна, а нотатки із зустрічей публікуються після кожного заняття, щоб відсутні могли стежити за перебігом.$demo_p9_uk$, false,
    '2026-02-10T09:00:00Z', '2026-02-10T09:00:00Z'
  )
on conflict (id) do update
  set locale = excluded.locale,
      title = excluded.title,
      summary = excluded.summary,
      body = excluded.body,
      needs_review = excluded.needs_review
where (
  public.project_translations.locale,
  public.project_translations.title,
  public.project_translations.summary,
  public.project_translations.body,
  public.project_translations.needs_review
) is distinct from (
  excluded.locale,
  excluded.title,
  excluded.summary,
  excluded.body,
  excluded.needs_review
);

-- P10 — published, featured rank 4
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000217', 'demo-cultural-exchange', 'published', 4,
  'demo/projects/demo-cultural-exchange-cover.png',
  '2026-03-05', '2026-05-20', '2026-03-01T10:00:00Z',
  '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z'
)
on conflict (id) do update
  set slug = excluded.slug,
      status = excluded.status,
      featured_rank = excluded.featured_rank,
      cover_path = excluded.cover_path,
      start_date = excluded.start_date,
      end_date = excluded.end_date,
      published_at = excluded.published_at
where (
  public.projects.slug,
  public.projects.status,
  public.projects.featured_rank,
  public.projects.cover_path,
  public.projects.start_date,
  public.projects.end_date,
  public.projects.published_at
) is distinct from (
  excluded.slug,
  excluded.status,
  excluded.featured_rank,
  excluded.cover_path,
  excluded.start_date,
  excluded.end_date,
  excluded.published_at
);

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002271',
    '10000000-0000-4000-8000-000000000217', 'en', 'Neighbourhood Cultural Exchange (Fictional Demo)',
    'A fictional exchange of recipes, songs and craft skills between two neighbourhood groups.',
    $demo_p10_en$Two fictional neighbourhood groups meet once a month to share recipes, songs and craft techniques. Each evening has a single theme, and everyone brings one example from their own home or family tradition.

The series ends with an open evening where both groups present what they learned. All partner names, places and details in this fixture are invented for local layout testing.$demo_p10_en$, false,
    '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002272',
    '10000000-0000-4000-8000-000000000217', 'pl', 'Sąsiedzka wymiana kulturowa (fikcyjna wersja demo)',
    'Fikcyjna wymiana przepisów, piosenek i technik rękodzieła między dwiema grupami sąsiedzkimi.',
    $demo_p10_pl$Dwie fikcyjne grupy sąsiedzkie spotykają się raz w miesiącu, aby dzielić się przepisami, piosenkami i technikami rękodzieła. Każdy wieczór ma jeden temat, a uczestnicy przynoszą po jednym przykładzie z własnego domu lub tradycji rodzinnej.

Cykl kończy się otwartym wieczorem, podczas którego obie grupy pokazują, czego się nauczyły. Wszystkie nazwy partnerów, miejsca i szczegóły w tym fixturze są wymyślone na potrzeby testowania układu strony.$demo_p10_pl$, false,
    '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002273',
    '10000000-0000-4000-8000-000000000217', 'uk', 'Сусідський культурний обмін (фіктивна демоверсія)',
    'Фіктивний обмін рецептами, піснями й техніками рукоділля між двома сусідськими групами.',
    $demo_p10_uk$Дві вигадані сусідські групи зустрічаються раз на місяць, щоб ділитися рецептами, піснями та техніками рукоділля. Кожен вечір має одну тему, і всі приносять по одному прикладу з власної оселі чи родинної традиції.

Серія завершується відкритим вечором, де обидві групи показують, чого навчилися. Усі назви партнерів, місця й подробиці в цій фікстурі вигадані для локальної перевірки макета.$demo_p10_uk$, false,
    '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z'
  )
on conflict (id) do update
  set locale = excluded.locale,
      title = excluded.title,
      summary = excluded.summary,
      body = excluded.body,
      needs_review = excluded.needs_review
where (
  public.project_translations.locale,
  public.project_translations.title,
  public.project_translations.summary,
  public.project_translations.body,
  public.project_translations.needs_review
) is distinct from (
  excluded.locale,
  excluded.title,
  excluded.summary,
  excluded.body,
  excluded.needs_review
);

-- P11 — published, featured rank 6
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000218', 'demo-youth-theatre', 'published', 6,
  'demo/projects/demo-youth-theatre-cover.png',
  '2026-04-10', '2026-07-15', '2026-04-05T09:00:00Z',
  '2026-04-05T09:00:00Z', '2026-04-05T09:00:00Z'
)
on conflict (id) do update
  set slug = excluded.slug,
      status = excluded.status,
      featured_rank = excluded.featured_rank,
      cover_path = excluded.cover_path,
      start_date = excluded.start_date,
      end_date = excluded.end_date,
      published_at = excluded.published_at
where (
  public.projects.slug,
  public.projects.status,
  public.projects.featured_rank,
  public.projects.cover_path,
  public.projects.start_date,
  public.projects.end_date,
  public.projects.published_at
) is distinct from (
  excluded.slug,
  excluded.status,
  excluded.featured_rank,
  excluded.cover_path,
  excluded.start_date,
  excluded.end_date,
  excluded.published_at
);

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002281',
    '10000000-0000-4000-8000-000000000218', 'en', 'Youth Theatre Studio (Fictional Demo)',
    'A fictional youth theatre studio preparing a small street performance.',
    $demo_p11_en$A group of young people meets after school to build a short street performance from scratch. The studio covers voice, movement and simple stage design, with older participants mentoring newcomers.

The fictional season ends with two open rehearsals in a neighbourhood square. No real venue, school or partner is named in this fixture.$demo_p11_en$, false,
    '2026-04-05T09:00:00Z', '2026-04-05T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002282',
    '10000000-0000-4000-8000-000000000218', 'pl', 'Studio teatralne dla młodzieży (fikcyjna wersja demo)',
    'Fikcyjne studio teatralne przygotowujące krótki występ plenerowy.',
    $demo_p11_pl$Grupa młodych osób spotyka się po szkole, aby od podstaw przygotować krótki występ uliczny. Zajęcia obejmują pracę z głosem, ruchem i prostą scenografią, a starsi uczestnicy wspierają nowych.

Fikcyjny sezon kończy się dwiema otwartymi próbami na sąsiedzkim placu. W tym fixturze nie występują prawdziwe sale, szkoły ani partnerzy.$demo_p11_pl$, false,
    '2026-04-05T09:00:00Z', '2026-04-05T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002283',
    '10000000-0000-4000-8000-000000000218', 'uk', 'Молодіжна театральна студія (фіктивна демоверсія)',
    'Фіктивна молодіжна театральна студія, що готує невелику вуличну виставу.',
    $demo_p11_uk$Група молодих людей зустрічається після школи, щоб з нуля підготувати коротку вуличну виставу. Заняття охоплюють роботу з голосом, рухом і простими декораціями, а старші учасники підтримують новачків.

Фіктивний сезон завершується двома відкритими репетиціями на сусідській площі. У цій фікстурі не згадано справжніх залів, шкіл чи партнерів.$demo_p11_uk$, false,
    '2026-04-05T09:00:00Z', '2026-04-05T09:00:00Z'
  )
on conflict (id) do update
  set locale = excluded.locale,
      title = excluded.title,
      summary = excluded.summary,
      body = excluded.body,
      needs_review = excluded.needs_review
where (
  public.project_translations.locale,
  public.project_translations.title,
  public.project_translations.summary,
  public.project_translations.body,
  public.project_translations.needs_review
) is distinct from (
  excluded.locale,
  excluded.title,
  excluded.summary,
  excluded.body,
  excluded.needs_review
);

-- P12 — published, not featured
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000219', 'demo-oral-history-archive', 'published', null,
  'demo/projects/demo-oral-history-archive-cover.png',
  '2026-01-20', '2026-12-15', '2026-01-15T09:00:00Z',
  '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'
)
on conflict (id) do update
  set slug = excluded.slug,
      status = excluded.status,
      featured_rank = excluded.featured_rank,
      cover_path = excluded.cover_path,
      start_date = excluded.start_date,
      end_date = excluded.end_date,
      published_at = excluded.published_at
where (
  public.projects.slug,
  public.projects.status,
  public.projects.featured_rank,
  public.projects.cover_path,
  public.projects.start_date,
  public.projects.end_date,
  public.projects.published_at
) is distinct from (
  excluded.slug,
  excluded.status,
  excluded.featured_rank,
  excluded.cover_path,
  excluded.start_date,
  excluded.end_date,
  excluded.published_at
);

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002291',
    '10000000-0000-4000-8000-000000000219', 'en', 'Oral History Archive (Fictional Demo)',
    'A fictional oral-history archive collecting short recorded memories from residents.',
    $demo_p12_en$Volunteers record short conversations with residents about everyday life in the neighbourhood. Each recording is transcribed, lightly edited and stored with the speaker's consent in this fictional scenario.

The archive is organised by theme rather than by person, so future visitors can follow a topic across several voices. All contributors, dates and places in this fixture are invented.$demo_p12_en$, false,
    '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002292',
    '10000000-0000-4000-8000-000000000219', 'pl', 'Archiwum historii mówionej (fikcyjna wersja demo)',
    'Fikcyjne archiwum historii mówionej gromadzące krótkie wspomnienia mieszkańców.',
    $demo_p12_pl$Wolontariusze nagrywają krótkie rozmowy z mieszkańcami o codziennym życiu w sąsiedztwie. Każde nagranie jest przepisywane, lekko redagowane i przechowywane za zgodą osoby mówiącej w tym fikcyjnym scenariuszu.

Archiwum jest uporządkowane tematycznie, a nie według osób, dzięki czemu przyszli odwiedzający mogą śledzić jeden wątek w kilku relacjach. Wszyscy narratorzy, daty i miejsca w tym fixturze są wymyśleni.$demo_p12_pl$, false,
    '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002293',
    '10000000-0000-4000-8000-000000000219', 'uk', 'Архів усної історії (фіктивна демоверсія)',
    'Фіктивний архів усної історії, що збирає короткі спогади мешканців.',
    $demo_p12_uk$Волонтери записують короткі розмови з мешканцями про повсякденне життя в сусідстві. Кожен запис розшифровується, легко редагується й зберігається за згодою мовця в цьому вигаданому сценарії.

Архів упорядковано за темами, а не за людьми, тож майбутні відвідувачі можуть простежити одну тему в кількох голосах. Усі оповідачі, дати й місця в цій фікстурі вигадані.$demo_p12_uk$, false,
    '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'
  )
on conflict (id) do update
  set locale = excluded.locale,
      title = excluded.title,
      summary = excluded.summary,
      body = excluded.body,
      needs_review = excluded.needs_review
where (
  public.project_translations.locale,
  public.project_translations.title,
  public.project_translations.summary,
  public.project_translations.body,
  public.project_translations.needs_review
) is distinct from (
  excluded.locale,
  excluded.title,
  excluded.summary,
  excluded.body,
  excluded.needs_review
);

-- P13 — published, not featured
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000220', 'demo-volunteer-academy', 'published', null,
  'demo/projects/demo-volunteer-academy-cover.png',
  '2026-09-01', '2026-11-30', '2026-08-25T09:00:00Z',
  '2026-08-25T09:00:00Z', '2026-08-25T09:00:00Z'
)
on conflict (id) do update
  set slug = excluded.slug,
      status = excluded.status,
      featured_rank = excluded.featured_rank,
      cover_path = excluded.cover_path,
      start_date = excluded.start_date,
      end_date = excluded.end_date,
      published_at = excluded.published_at
where (
  public.projects.slug,
  public.projects.status,
  public.projects.featured_rank,
  public.projects.cover_path,
  public.projects.start_date,
  public.projects.end_date,
  public.projects.published_at
) is distinct from (
  excluded.slug,
  excluded.status,
  excluded.featured_rank,
  excluded.cover_path,
  excluded.start_date,
  excluded.end_date,
  excluded.published_at
);

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002301',
    '10000000-0000-4000-8000-000000000220', 'en', 'Volunteer Academy (Fictional Demo)',
    'A fictional training academy for new volunteers.',
    $demo_p13_en$New volunteers join a short training cycle covering welcoming visitors, accessibility basics and safe event support. Sessions mix short presentations with practical exercises in pairs.

After the training, participants can shadow an experienced volunteer at a fictional community event. The academy is free in this fixture, and all organisers are fictional.$demo_p13_en$, false,
    '2026-08-25T09:00:00Z', '2026-08-25T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002302',
    '10000000-0000-4000-8000-000000000220', 'pl', 'Akademia wolontariatu (fikcyjna wersja demo)',
    'Fikcyjna akademia szkoleniowa dla nowych osób wolontariackich.',
    $demo_p13_pl$Nowe osoby wolontariackie rozpoczynają krótki cykl szkoleń obejmujący witanie odwiedzających, podstawy dostępności i bezpieczne wsparcie wydarzeń. Zajęcia łączą krótkie prezentacje z ćwiczeniami praktycznymi w parach.

Po szkoleniu uczestnicy mogą towarzyszyć doświadczonej osobie podczas fikcyjnego wydarzenia sąsiedzkiego. W tym fixturze akademia jest bezpłatna, a wszystkie osoby organizujące są wymyślone.$demo_p13_pl$, false,
    '2026-08-25T09:00:00Z', '2026-08-25T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002303',
    '10000000-0000-4000-8000-000000000220', 'uk', 'Волонтерська академія (фіктивна демоверсія)',
    'Фіктивна навчальна академія для нових волонтерів.',
    $demo_p13_uk$Нові волонтери проходять короткий цикл навчання: привітання відвідувачів, основи доступності та безпечна підтримка подій. Заняття поєднують короткі презентації з практичними вправами в парах.

Після навчання учасники можуть супроводжувати досвідченого волонтера на вигаданій громадській події. У цій фікстурі академія безкоштовна, а всі організатори вигадані.$demo_p13_uk$, false,
    '2026-08-25T09:00:00Z', '2026-08-25T09:00:00Z'
  )
on conflict (id) do update
  set locale = excluded.locale,
      title = excluded.title,
      summary = excluded.summary,
      body = excluded.body,
      needs_review = excluded.needs_review
where (
  public.project_translations.locale,
  public.project_translations.title,
  public.project_translations.summary,
  public.project_translations.body,
  public.project_translations.needs_review
) is distinct from (
  excluded.locale,
  excluded.title,
  excluded.summary,
  excluded.body,
  excluded.needs_review
);

-- P14 — published, not featured
insert into public.projects (
  id, slug, status, featured_rank, cover_path, start_date, end_date, published_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000221', 'demo-neighbourhood-festival', 'published', null,
  'demo/projects/demo-neighbourhood-festival-cover.png',
  '2026-08-14', '2026-08-16', '2026-08-01T09:00:00Z',
  '2026-08-01T09:00:00Z', '2026-08-01T09:00:00Z'
)
on conflict (id) do update
  set slug = excluded.slug,
      status = excluded.status,
      featured_rank = excluded.featured_rank,
      cover_path = excluded.cover_path,
      start_date = excluded.start_date,
      end_date = excluded.end_date,
      published_at = excluded.published_at
where (
  public.projects.slug,
  public.projects.status,
  public.projects.featured_rank,
  public.projects.cover_path,
  public.projects.start_date,
  public.projects.end_date,
  public.projects.published_at
) is distinct from (
  excluded.slug,
  excluded.status,
  excluded.featured_rank,
  excluded.cover_path,
  excluded.start_date,
  excluded.end_date,
  excluded.published_at
);

insert into public.project_translations (
  id, project_id, locale, title, summary, body, needs_review, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000002311',
    '10000000-0000-4000-8000-000000000221', 'en', 'Neighbourhood Festival (Fictional Demo)',
    'A fictional three-day neighbourhood festival with music, food and open workshops.',
    $demo_p14_en$A fictional weekend festival brings together local musicians, home cooks and craft groups on a single street. The programme mixes short concerts with open workshops and a shared evening meal.

Everything is planned so that visitors can drop in for an hour or stay for the whole day. Venue names, performers and sponsors in this fixture are invented for local design testing.$demo_p14_en$, false,
    '2026-08-01T09:00:00Z', '2026-08-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002312',
    '10000000-0000-4000-8000-000000000221', 'pl', 'Festiwal sąsiedzki (fikcyjna wersja demo)',
    'Fikcyjny trzydniowy festiwal sąsiedzki z muzyką, jedzeniem i otwartymi warsztatami.',
    $demo_p14_pl$Fikcyjny weekendowy festiwal łączy lokalnych muzyków, domowych kucharzy i grupy rękodzielnicze na jednej ulicy. Program zawiera krótkie koncerty, otwarte warsztaty i wspólny wieczorny posiłek.

Wszystko zaplanowano tak, aby odwiedzający mogli wpaść na godzinę albo zostać na cały dzień. Nazwy miejsc, wykonawców i sponsorów w tym fixturze są wymyślone na potrzeby lokalnego testowania projektu.$demo_p14_pl$, false,
    '2026-08-01T09:00:00Z', '2026-08-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000002313',
    '10000000-0000-4000-8000-000000000221', 'uk', 'Сусідський фестиваль (фіктивна демоверсія)',
    'Фіктивний триденний сусідський фестиваль із музикою, їжею та відкритими майстернями.',
    $demo_p14_uk$Вигаданий фестиваль вихідного дня збирає місцевих музикантів, домашніх кухарів і групи рукоділля на одній вулиці. Програма поєднує короткі концерти з відкритими майстернями та спільною вечерею.

Усе сплановано так, щоб відвідувачі могли зайти на годину або залишитися на цілий день. Назви локацій, виконавців і спонсорів у цій фікстурі вигадані для локальної перевірки дизайну.$demo_p14_uk$, false,
    '2026-08-01T09:00:00Z', '2026-08-01T09:00:00Z'
  )
on conflict (id) do update
  set locale = excluded.locale,
      title = excluded.title,
      summary = excluded.summary,
      body = excluded.body,
      needs_review = excluded.needs_review
where (
  public.project_translations.locale,
  public.project_translations.title,
  public.project_translations.summary,
  public.project_translations.body,
  public.project_translations.needs_review
) is distinct from (
  excluded.locale,
  excluded.title,
  excluded.summary,
  excluded.body,
  excluded.needs_review
);

-- ===========================================================================
-- Team: 5 members = 1 reused base fixture + 4 new; neutral generated avatars
-- ===========================================================================

insert into public.team_members (
  id, name, status, sort_order, portrait_path, published_at, created_at, updated_at
)
values
  (
    '00000000-0000-4000-8000-000000000301', 'Demo Member One (Fictional)', 'published', 1,
    'demo/team/demo-member-one.png', '2026-01-05T12:00:00Z',
    '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000310', 'Demo Member Two (Fictional)', 'published', 2,
    'demo/team/demo-member-two.png', '2026-01-05T12:00:00Z',
    '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000311', 'Demo Member Three (Fictional)', 'published', 3,
    'demo/team/demo-member-three.png', '2026-01-05T12:00:00Z',
    '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000312', 'Demo Member Four (Fictional)', 'published', 4,
    'demo/team/demo-member-four.png', '2026-01-05T12:00:00Z',
    '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000313', 'Demo Member Five (Fictional)', 'published', 5,
    'demo/team/demo-member-five.png', '2026-01-05T12:00:00Z',
    '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'
  )
on conflict (id) do update
  set name = excluded.name,
      status = excluded.status,
      sort_order = excluded.sort_order,
      portrait_path = excluded.portrait_path,
      published_at = excluded.published_at
where (
  public.team_members.name,
  public.team_members.status,
  public.team_members.sort_order,
  public.team_members.portrait_path,
  public.team_members.published_at
) is distinct from (
  excluded.name,
  excluded.status,
  excluded.sort_order,
  excluded.portrait_path,
  excluded.published_at
);

insert into public.team_member_translations (
  id, member_id, locale, role, bio, needs_review, created_at, updated_at
)
values
  -- member one (base row)
  ('00000000-0000-4000-8000-000000000311', '00000000-0000-4000-8000-000000000301', 'en',
   'Demo Coordinator (Fictional)',
   'Fictional biography for local demo testing only.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000312', '00000000-0000-4000-8000-000000000301', 'pl',
   'Koordynatorka demonstracyjna (fikcyjna)',
   'Fikcyjna biografia używana wyłącznie w lokalnym środowisku demonstracyjnym.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000313', '00000000-0000-4000-8000-000000000301', 'uk',
   'Демонстраційна координаторка (фіктивна)',
   'Фіктивна біографія, що використовується лише в локальному демонстраційному середовищі.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  -- member two
  ('10000000-0000-4000-8000-000000003101', '10000000-0000-4000-8000-000000000310', 'en',
   'Demo Editor (Fictional)',
   'Fictional biography for local demo testing only.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  ('10000000-0000-4000-8000-000000003102', '10000000-0000-4000-8000-000000000310', 'pl',
   'Redaktorka demonstracyjna (fikcyjna)',
   'Fikcyjna biografia używana wyłącznie w lokalnym środowisku demonstracyjnym.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  ('10000000-0000-4000-8000-000000003103', '10000000-0000-4000-8000-000000000310', 'uk',
   'Демонстраційна редакторка (фіктивна)',
   'Фіктивна біографія, що використовується лише в локальному демонстраційному середовищі.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  -- member three
  ('10000000-0000-4000-8000-000000003111', '10000000-0000-4000-8000-000000000311', 'en',
   'Demo Producer (Fictional)',
   'Fictional biography for local demo testing only.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  ('10000000-0000-4000-8000-000000003112', '10000000-0000-4000-8000-000000000311', 'pl',
   'Producentka demonstracyjna (fikcyjna)',
   'Fikcyjna biografia używana wyłącznie w lokalnym środowisku demonstracyjnym.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  ('10000000-0000-4000-8000-000000003113', '10000000-0000-4000-8000-000000000311', 'uk',
   'Демонстраційна продюсерка (фіктивна)',
   'Фіктивна біографія, що використовується лише в локальному демонстраційному середовищі.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  -- member four
  ('10000000-0000-4000-8000-000000003121', '10000000-0000-4000-8000-000000000312', 'en',
   'Demo Researcher (Fictional)',
   'Fictional biography for local demo testing only.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  ('10000000-0000-4000-8000-000000003122', '10000000-0000-4000-8000-000000000312', 'pl',
   'Badaczka demonstracyjna (fikcyjna)',
   'Fikcyjna biografia używana wyłącznie w lokalnym środowisku demonstracyjnym.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  ('10000000-0000-4000-8000-000000003123', '10000000-0000-4000-8000-000000000312', 'uk',
   'Демонстраційна дослідниця (фіктивна)',
   'Фіктивна біографія, що використовується лише в локальному демонстраційному середовищі.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  -- member five
  ('10000000-0000-4000-8000-000000003131', '10000000-0000-4000-8000-000000000313', 'en',
   'Demo Volunteer (Fictional)',
   'Fictional biography for local demo testing only.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  ('10000000-0000-4000-8000-000000003132', '10000000-0000-4000-8000-000000000313', 'pl',
   'Wolontariuszka demonstracyjna (fikcyjna)',
   'Fikcyjna biografia używana wyłącznie w lokalnym środowisku demonstracyjnym.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z'),
  ('10000000-0000-4000-8000-000000003133', '10000000-0000-4000-8000-000000000313', 'uk',
   'Демонстраційна волонтерка (фіктивна)',
   'Фіктивна біографія, що використовується лише в локальному демонстраційному середовищі.', false,
   '2026-01-05T12:00:00Z', '2026-01-05T12:00:00Z')
on conflict (id) do update
  set member_id = excluded.member_id,
      locale = excluded.locale,
      role = excluded.role,
      bio = excluded.bio,
      needs_review = excluded.needs_review
where (
  public.team_member_translations.member_id,
  public.team_member_translations.locale,
  public.team_member_translations.role,
  public.team_member_translations.bio,
  public.team_member_translations.needs_review
) is distinct from (
  excluded.member_id,
  excluded.locale,
  excluded.role,
  excluded.bio,
  excluded.needs_review
);

-- ===========================================================================
-- Publications: 6 total = 2 reused base fixtures + 4 new; 7 PDF file rows
-- Across EN/PL/UK, with generated PDFs in public-documents.
-- ===========================================================================

insert into public.publications (
  id, slug, status, language, publication_date, external_url, sort_order, published_at, created_at, updated_at
)
values
  (
    '00000000-0000-4000-8000-000000000401', 'demo-cultural-bridges-report', 'published', 'en', '2026-02-01', null, 1,
    '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z'
  ),
  (
    '00000000-0000-4000-8000-000000000402', 'demo-community-zine', 'published', 'pl', '2026-02-15', null, 2,
    '2026-02-15T09:00:00Z', '2026-02-15T09:00:00Z', '2026-02-15T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000410', 'demo-poetry-anthology', 'published', 'uk', '2026-03-01', null, 3,
    '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000411', 'demo-disinformation-notes', 'published', 'en', '2026-03-10', null, 4,
    '2026-03-10T09:00:00Z', '2026-03-10T09:00:00Z', '2026-03-10T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000412', 'demo-volunteer-handbook', 'published', 'pl', '2026-03-20', null, 5,
    '2026-03-20T09:00:00Z', '2026-03-20T09:00:00Z', '2026-03-20T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000413', 'demo-ecology-report', 'published', 'uk', '2026-04-01', null, 6,
    '2026-04-01T09:00:00Z', '2026-04-01T09:00:00Z', '2026-04-01T09:00:00Z'
  )
on conflict (id) do update
  set slug = excluded.slug,
      status = excluded.status,
      language = excluded.language,
      publication_date = excluded.publication_date,
      external_url = excluded.external_url,
      sort_order = excluded.sort_order,
      published_at = excluded.published_at
where (
  public.publications.slug,
  public.publications.status,
  public.publications.language,
  public.publications.publication_date,
  public.publications.external_url,
  public.publications.sort_order,
  public.publications.published_at
) is distinct from (
  excluded.slug,
  excluded.status,
  excluded.language,
  excluded.publication_date,
  excluded.external_url,
  excluded.sort_order,
  excluded.published_at
);

insert into public.publication_translations (
  id, publication_id, locale, title, abstract, authors, needs_review, created_at, updated_at
)
values
  -- P1 (base row)
  ('00000000-0000-4000-8000-000000000411', '00000000-0000-4000-8000-000000000401', 'en',
   'Cultural Bridges Report (Fictional Demo)',
   'A fictional report abstract for local design testing.',
   'Demo Author One (Fictional)', false,
   '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000412', '00000000-0000-4000-8000-000000000401', 'pl',
   'Raport o mostach kulturowych (fikcyjna wersja demo)',
   'Fikcyjne streszczenie raportu na potrzeby lokalnego środowiska demonstracyjnego.',
   'Autor demonstracyjny (fikcyjny)', false,
   '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000413', '00000000-0000-4000-8000-000000000401', 'uk',
   'Звіт про культурні мости (фіктивна демоверсія)',
   'Фіктивний огляд звіту для локального демонстраційного середовища.',
   'Демонстраційний автор (фіктивний)', false,
   '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z'),
  -- P2 (base row + two new translations)
  ('00000000-0000-4000-8000-000000000421', '00000000-0000-4000-8000-000000000402', 'en',
   'Community Zine (Fictional Demo)',
   'A fictional community zine abstract.',
   'Demo Editorial Collective (Fictional)', false,
   '2026-02-15T09:00:00Z', '2026-02-15T09:00:00Z'),
  ('10000000-0000-4000-8000-000000004220', '00000000-0000-4000-8000-000000000402', 'pl',
   'Zine społeczny (fikcyjna wersja demo)',
   'Fikcyjne streszczenie zina społecznego.',
   'Kolektyw redakcyjny (fikcyjny)', false,
   '2026-02-15T09:00:00Z', '2026-02-15T09:00:00Z'),
  ('10000000-0000-4000-8000-000000004221', '00000000-0000-4000-8000-000000000402', 'uk',
   'Громадський зін (фіктивна демоверсія)',
   'Фіктивний опис громадського зіну.',
   'Демонстраційний редакційний колектив (фіктивний)', false,
   '2026-02-15T09:00:00Z', '2026-02-15T09:00:00Z'),
  -- P3
  ('10000000-0000-4000-8000-000000004210', '10000000-0000-4000-8000-000000000410', 'en',
   'Poetry Anthology (Fictional Demo)',
   'A fictional poetry anthology abstract.',
   'Demo Poets Circle (Fictional)', false,
   '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z'),
  ('10000000-0000-4000-8000-000000004211', '10000000-0000-4000-8000-000000000410', 'pl',
   'Antologia poezji (fikcyjna wersja demo)',
   'Fikcyjne streszczenie antologii poezji.',
   'Krąg poetów demonstracyjnych (fikcyjny)', false,
   '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z'),
  ('10000000-0000-4000-8000-000000004212', '10000000-0000-4000-8000-000000000410', 'uk',
   'Антологія поезії (фіктивна демоверсія)',
   'Фіктивний опис антології поезії.',
   'Демонстраційне коло поетів (фіктивне)', false,
   '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z'),
  -- P4 (EN only; fallback exercise)
  ('10000000-0000-4000-8000-000000004230', '10000000-0000-4000-8000-000000000411', 'en',
   'Disinformation Field Notes (Fictional Demo)',
   'A fictional media-literacy field note.',
   'Demo Research Desk (Fictional)', false,
   '2026-03-10T09:00:00Z', '2026-03-10T09:00:00Z'),
  -- P5
  ('10000000-0000-4000-8000-000000004240', '10000000-0000-4000-8000-000000000412', 'en',
   'Volunteer Handbook (Fictional Demo)',
   'A fictional volunteer handbook abstract.',
   'Demo Volunteer Team (Fictional)', false,
   '2026-03-20T09:00:00Z', '2026-03-20T09:00:00Z'),
  ('10000000-0000-4000-8000-000000004241', '10000000-0000-4000-8000-000000000412', 'pl',
   'Poradnik wolontariusza (fikcyjna wersja demo)',
   'Fikcyjne streszczenie poradnika wolontariusza.',
   'Zespół wolontariuszy demonstracyjnych (fikcyjny)', false,
   '2026-03-20T09:00:00Z', '2026-03-20T09:00:00Z'),
  -- P6
  ('10000000-0000-4000-8000-000000004250', '10000000-0000-4000-8000-000000000413', 'en',
   'Ecology Listening Report (Fictional Demo)',
   'A fictional ecology listening report abstract.',
   'Demo Ecology Circle (Fictional)', false,
   '2026-04-01T09:00:00Z', '2026-04-01T09:00:00Z'),
  ('10000000-0000-4000-8000-000000004251', '10000000-0000-4000-8000-000000000413', 'uk',
   'Екологічний звіт (фіктивна демоверсія)',
   'Фіктивний опис екологічного звіту.',
   'Демонстраційне екологічне коло (фіктивне)', false,
   '2026-04-01T09:00:00Z', '2026-04-01T09:00:00Z')
on conflict (id) do update
  set publication_id = excluded.publication_id,
      locale = excluded.locale,
      title = excluded.title,
      abstract = excluded.abstract,
      authors = excluded.authors,
      needs_review = excluded.needs_review
where (
  public.publication_translations.publication_id,
  public.publication_translations.locale,
  public.publication_translations.title,
  public.publication_translations.abstract,
  public.publication_translations.authors,
  public.publication_translations.needs_review
) is distinct from (
  excluded.publication_id,
  excluded.locale,
  excluded.title,
  excluded.abstract,
  excluded.authors,
  excluded.needs_review
);

insert into public.publication_files (
  id, publication_id, locale, label, storage_path, mime_type, file_size_bytes, created_at, updated_at
)
values
  ('00000000-0000-4000-8000-000000000431', '00000000-0000-4000-8000-000000000401', 'en',
   'English PDF (fictional demo)', 'demo/publications/demo-cultural-bridges-report-en.pdf',
   'application/pdf', null, '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000432', '00000000-0000-4000-8000-000000000401', 'pl',
   'Polish PDF (fictional demo)', 'demo/publications/demo-cultural-bridges-report-pl.pdf',
   'application/pdf', null, '2026-02-01T09:00:00Z', '2026-02-01T09:00:00Z'),
  ('10000000-0000-4000-8000-000000000433', '00000000-0000-4000-8000-000000000402', 'pl',
   'Polish PDF (fictional demo)', 'demo/publications/demo-community-zine-pl.pdf',
   'application/pdf', null, '2026-02-15T09:00:00Z', '2026-02-15T09:00:00Z'),
  ('10000000-0000-4000-8000-000000000434', '10000000-0000-4000-8000-000000000410', 'uk',
   'Ukrainian PDF (fictional demo)', 'demo/publications/demo-poetry-anthology-uk.pdf',
   'application/pdf', null, '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z'),
  ('10000000-0000-4000-8000-000000000435', '10000000-0000-4000-8000-000000000411', 'en',
   'English PDF (fictional demo)', 'demo/publications/demo-disinformation-notes-en.pdf',
   'application/pdf', null, '2026-03-10T09:00:00Z', '2026-03-10T09:00:00Z'),
  ('10000000-0000-4000-8000-000000000436', '10000000-0000-4000-8000-000000000412', 'pl',
   'Polish PDF (fictional demo)', 'demo/publications/demo-volunteer-handbook-pl.pdf',
   'application/pdf', null, '2026-03-20T09:00:00Z', '2026-03-20T09:00:00Z'),
  ('10000000-0000-4000-8000-000000000437', '10000000-0000-4000-8000-000000000413', 'uk',
   'Ukrainian PDF (fictional demo)', 'demo/publications/demo-ecology-report-uk.pdf',
   'application/pdf', null, '2026-04-01T09:00:00Z', '2026-04-01T09:00:00Z')
on conflict (id) do update
  set publication_id = excluded.publication_id,
      locale = excluded.locale,
      label = excluded.label,
      storage_path = excluded.storage_path,
      mime_type = excluded.mime_type,
      file_size_bytes = excluded.file_size_bytes
where (
  public.publication_files.publication_id,
  public.publication_files.locale,
  public.publication_files.label,
  public.publication_files.storage_path,
  public.publication_files.mime_type,
  public.publication_files.file_size_bytes
) is distinct from (
  excluded.publication_id,
  excluded.locale,
  excluded.label,
  excluded.storage_path,
  excluded.mime_type,
  excluded.file_size_bytes
);

-- ===========================================================================
-- Organization documents: 3 file-based PDFs (EN/PL/UK editions).
-- The base `regulations` row (id …601) is the D-12 in-app reader and is left
-- untouched; demo documents use their own UUID namespace. Each demo document
-- keeps all three translations so every UI locale resolves a title.
-- ===========================================================================

insert into public.organization_documents (
  id, slug, status, document_type, language, publication_date, storage_path, mime_type,
  file_size_bytes, sort_order, published_at, created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000000610', 'demo-statute-en', 'published', 'statute', 'en', '2026-01-15',
    'demo/documents/demo-statute-en.pdf', 'application/pdf', null, 10,
    '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000620', 'demo-statute-pl', 'published', 'statute', 'pl', '2026-01-15',
    'demo/documents/demo-statute-pl.pdf', 'application/pdf', null, 11,
    '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000621', 'demo-statute-uk', 'published', 'statute', 'uk', '2026-01-15',
    'demo/documents/demo-statute-uk.pdf', 'application/pdf', null, 12,
    '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'
  )
on conflict (id) do update
  set slug = excluded.slug,
      status = excluded.status,
      document_type = excluded.document_type,
      language = excluded.language,
      publication_date = excluded.publication_date,
      storage_path = excluded.storage_path,
      mime_type = excluded.mime_type,
      file_size_bytes = excluded.file_size_bytes,
      sort_order = excluded.sort_order,
      published_at = excluded.published_at
where (
  public.organization_documents.slug,
  public.organization_documents.status,
  public.organization_documents.document_type,
  public.organization_documents.language,
  public.organization_documents.publication_date,
  public.organization_documents.storage_path,
  public.organization_documents.mime_type,
  public.organization_documents.file_size_bytes,
  public.organization_documents.sort_order,
  public.organization_documents.published_at
) is distinct from (
  excluded.slug,
  excluded.status,
  excluded.document_type,
  excluded.language,
  excluded.publication_date,
  excluded.storage_path,
  excluded.mime_type,
  excluded.file_size_bytes,
  excluded.sort_order,
  excluded.published_at
);

insert into public.organization_document_translations (
  id, document_id, locale, title, description, body, needs_review, created_at, updated_at
)
values
  -- English edition (base translations repurposed)
  ('10000000-0000-4000-8000-000000006100', '10000000-0000-4000-8000-000000000610', 'en',
   'Demo Statute — English edition (Fictional)',
   'Fictional demo document for local design testing.', null, false,
   '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'),
  ('10000000-0000-4000-8000-000000006101', '10000000-0000-4000-8000-000000000610', 'pl',
   'Statut demonstracyjny — wydanie angielskie (fikcyjne)',
   'Fikcyjny dokument demonstracyjny do lokalnego testowania projektu.', null, false,
   '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'),
  ('10000000-0000-4000-8000-000000006102', '10000000-0000-4000-8000-000000000610', 'uk',
   'Демонстраційний статут — англійське видання (фіктивне)',
   'Фіктивний демонстраційний документ для локального тестування дизайну.', null, false,
   '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'),
  -- Polish edition
  ('10000000-0000-4000-8000-000000006210', '10000000-0000-4000-8000-000000000620', 'en',
   'Demo Statute — Polish edition (Fictional)',
   'Fictional demo document for local design testing.', null, false,
   '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'),
  ('10000000-0000-4000-8000-000000006211', '10000000-0000-4000-8000-000000000620', 'pl',
   'Statut demonstracyjny — wydanie polskie (fikcyjne)',
   'Fikcyjny dokument demonstracyjny do lokalnego testowania projektu.', null, false,
   '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'),
  ('10000000-0000-4000-8000-000000006212', '10000000-0000-4000-8000-000000000620', 'uk',
   'Демонстраційний статут — польське видання (фіктивне)',
   'Фіктивний демонстраційний документ для локального тестування дизайну.', null, false,
   '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'),
  -- Ukrainian edition
  ('10000000-0000-4000-8000-000000006220', '10000000-0000-4000-8000-000000000621', 'en',
   'Demo Statute — Ukrainian edition (Fictional)',
   'Fictional demo document for local design testing.', null, false,
   '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'),
  ('10000000-0000-4000-8000-000000006221', '10000000-0000-4000-8000-000000000621', 'pl',
   'Statut demonstracyjny — wydanie ukraińskie (fikcyjne)',
   'Fikcyjny dokument demonstracyjny do lokalnego testowania projektu.', null, false,
   '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z'),
  ('10000000-0000-4000-8000-000000006222', '10000000-0000-4000-8000-000000000621', 'uk',
   'Демонстраційний статут — українське видання (фіктивне)',
   'Фіктивний демонстраційний документ для локального тестування дизайну.', null, false,
   '2026-01-15T09:00:00Z', '2026-01-15T09:00:00Z')
on conflict (id) do update
  set document_id = excluded.document_id,
      locale = excluded.locale,
      title = excluded.title,
      description = excluded.description,
      body = excluded.body,
      needs_review = excluded.needs_review
where (
  public.organization_document_translations.document_id,
  public.organization_document_translations.locale,
  public.organization_document_translations.title,
  public.organization_document_translations.description,
  public.organization_document_translations.body,
  public.organization_document_translations.needs_review
) is distinct from (
  excluded.document_id,
  excluded.locale,
  excluded.title,
  excluded.description,
  excluded.body,
  excluded.needs_review
);

-- ===========================================================================
-- Calendar event links: two demo events linked to featured projects.
-- The base seed's fixture rows are left untouched so re-applying seed.sql stays
-- a no-op in the demo state. Total link rows after demo setup: 3 (base row
-- …503 plus demo-evt-0001 and demo-evt-0002); only the two demo rows use
-- `demo-calendar@example.invalid` and match the mock calendar.
-- ===========================================================================

insert into public.calendar_event_links (
  id, calendar_id, google_event_id, project_id, created_at, updated_at
)
values
  (
    '00000000-0000-4000-8000-000000000501', 'demo-calendar@example.invalid',
    'demo-evt-0001', '00000000-0000-4000-8000-000000000201',
    '2026-10-19T08:00:00Z', '2026-10-19T08:00:00Z'
  ),
  (
    '00000000-0000-4000-8000-000000000502', 'demo-calendar@example.invalid',
    'demo-evt-0002', '10000000-0000-4000-8000-000000000210',
    '2026-10-19T08:00:00Z', '2026-10-19T08:00:00Z'
  )
on conflict (id) do update
  set calendar_id = excluded.calendar_id,
      google_event_id = excluded.google_event_id,
      project_id = excluded.project_id
where (
  public.calendar_event_links.calendar_id,
  public.calendar_event_links.google_event_id,
  public.calendar_event_links.project_id
) is distinct from (
  excluded.calendar_id,
  excluded.google_event_id,
  excluded.project_id
);

-- ===========================================================================
-- Reader AST demo content (T-040 follow-up).
-- The EN-edition statute and the P1 publication get a small versioned AST per
-- locale so the long-form reader (rendered text + side TOC) is visible in the
-- local demo. Fictional demo copy only. The write trigger derives `body`;
-- the translation upserts above never touch body_ast/body_ast_version, so
-- re-running this seed stays idempotent.
-- ===========================================================================

update public.organization_document_translations
set body_ast = $${
  "kind": "document",
  "blocks": [
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "General provisions"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "This is a fictional demonstration statute used only to preview the long-form reader layout. It carries no legal meaning."}]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Membership"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Membership in the fictional association is open to everyone who supports its aims:"}]},
    {"kind": "list", "ordered": false, "items": [
      {"children": [{"kind": "text", "value": "regular members take part in projects and votes;"}]},
      {"children": [{"kind": "text", "value": "supporting members help with resources and outreach."}]}
    ]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Final provisions"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "This fictional text exists solely so the reader TOC, reading controls and language switch can be reviewed in the demo."}]}
  ]
}$$::jsonb,
    body_ast_version = 1
where id = '10000000-0000-4000-8000-000000006100';

update public.organization_document_translations
set body_ast = $${
  "kind": "document",
  "blocks": [
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Postanowienia ogólne"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "To fikcyjny statut demonstracyjny, służący wyłącznie do podglądu układu czytnika. Nie ma mocy prawnej."}]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Członkostwo"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Członkostwo w fikcyjnym stowarzyszeniu jest otwarte dla wszystkich, którzy popierają jego cele:"}]},
    {"kind": "list", "ordered": false, "items": [
      {"children": [{"kind": "text", "value": "członkowie zwyczajni biorą udział w projektach i głosowaniach;"}]},
      {"children": [{"kind": "text", "value": "członkowie wspierający pomagają zasobami i promocją."}]}
    ]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Postanowienia końcowe"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Ten fikcyjny tekst istnieje wyłącznie po to, by w środowisku demonstracyjnym sprawdzić spis treści, kontrolki czytania i przełącznik języka."}]}
  ]
}$$::jsonb,
    body_ast_version = 1
where id = '10000000-0000-4000-8000-000000006101';

update public.organization_document_translations
set body_ast = $${
  "kind": "document",
  "blocks": [
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Загальні положення"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Це фіктивний демонстраційний статут, потрібний лише для перегляду макета читача. Він не має юридичної сили."}]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Членство"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Членство у фіктивній спілці відкрите для всіх, хто підтримує її мету:"}]},
    {"kind": "list", "ordered": false, "items": [
      {"children": [{"kind": "text", "value": "дійсні члени беруть участь у проєктах і голосуваннях;"}]},
      {"children": [{"kind": "text", "value": "підтримувальні члени допомагають ресурсами та поширенням."}]}
    ]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Прикінцеві положення"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Цей фіктивний текст існує лише для того, щоб у демо перевірити зміст, елементи керування читанням і перемикач мови."}]}
  ]
}$$::jsonb,
    body_ast_version = 1
where id = '10000000-0000-4000-8000-000000006102';

update public.publication_translations
set body_ast = $${
  "kind": "document",
  "blocks": [
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Background"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "This fictional report summary demonstrates the publication reader. All people, numbers and events below are invented for design testing."}]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Method"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "The fictional editorial team reviewed three imaginary community projects and noted:"}]},
    {"kind": "list", "ordered": false, "items": [
      {"children": [{"kind": "text", "value": "shared language residencies build trust;"}]},
      {"children": [{"kind": "text", "value": "small grants unlock disproportionate participation."}]}
    ]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "What we learned"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Fictional conclusion: culture travels best through people, not paperwork."}]}
  ]
}$$::jsonb,
    body_ast_version = 1
where id = '00000000-0000-4000-8000-000000000411';

update public.publication_translations
set body_ast = $${
  "kind": "document",
  "blocks": [
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Tło"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "To fikcyjne streszczenie raportu pokazuje czytnik publikacji. Wszystkie osoby, liczby i wydarzenia zostały wymyślone na potrzeby testów projektu."}]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Metoda"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Fikcyjny zespół redakcyjny przejrzał trzy wymyślone projekty społeczne i odnotował:"}]},
    {"kind": "list", "ordered": false, "items": [
      {"children": [{"kind": "text", "value": "wspólne rezydencje językowe budują zaufanie;"}]},
      {"children": [{"kind": "text", "value": "drobne granty dają nieproporcjonalnie duży udział."}]}
    ]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Wnioski"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Fikcyjny wniosek: kultura najlepiej podróżuje przez ludzi, nie przez papiery."}]}
  ]
}$$::jsonb,
    body_ast_version = 1
where id = '00000000-0000-4000-8000-000000000412';

update public.publication_translations
set body_ast = $${
  "kind": "document",
  "blocks": [
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Передумови"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Цей фіктивний огляд звіту показує читач публікацій. Усі люди, числа й події нижче вигадані для тестування дизайну."}]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Метод"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Фіктивна редакційна команда переглянула три уявні громадські проєкти й занотувала:"}]},
    {"kind": "list", "ordered": false, "items": [
      {"children": [{"kind": "text", "value": "спільні мовні резиденції будують довіру;"}]},
      {"children": [{"kind": "text", "value": "малі гранти дають непропорційно велику участь."}]}
    ]},
    {"kind": "heading", "level": 2, "children": [{"kind": "text", "value": "Висновки"}]},
    {"kind": "paragraph", "children": [{"kind": "text", "value": "Фіктивний висновок: культура найкраще мандрує через людей, а не через папери."}]}
  ]
}$$::jsonb,
    body_ast_version = 1
where id = '00000000-0000-4000-8000-000000000413';

-- ---------------------------------------------------------------------------
-- T-048 organization settings (demo fixture; idempotent)
-- ---------------------------------------------------------------------------
-- SEED POLICY (T-048 gate fix): every organization fact below is clearly
-- fictional (example.test, invalid-checksum identifier placeholders).
-- Production values are authored through the admin after deploy, never seeded.
-- Demo reset re-seeds from scratch with the same fictional fixtures.

insert into public.organization_settings (key, value, visible) values
  ('org.settings_initialized', '{"en":"1"}'::jsonb, true),
  ('org.name', '{"en":"Example Culture Association (Fictional)"}'::jsonb, true),
  ('org.seat', '{"en":"Example City"}'::jsonb, true),
  ('org.nip', '{"en":"1234567890"}'::jsonb, true),
  ('org.regon', '{"en":"123456789"}'::jsonb, true),
  ('org.privacy_url', '{"en":"https://example.test/privacy"}'::jsonb, true),
  ('contact.email', '{"en":"contact@example.test"}'::jsonb, true),
  ('contact.phone', '{"en":"+00 000 000 000"}'::jsonb, true),
  ('contact.address', '{"en":"1 Example Street, 00000 Example City","pl":"ul. Przykladowa 1, 00-000 Example City","uk":"вул. Прикладова 1, 00000 Example City"}'::jsonb, true),
  ('contact.office_hours', '{"en":"Weekdays 00:00–00:00 (fixture)","pl":"dni robocze 00:00–00:00 (fikcja)","uk":"будні 00:00–00:00 (фікція)"}'::jsonb, true),
  ('contact.paper_mail_address', '{"en":"PO Box 0, 00000 Example City (fixture)","pl":"Skrytka pocztowa 0, 00-000 Example City (fikcja)","uk":"Абонентська скринька 0, 00000 Example City (фікція)"}'::jsonb, true),
  ('social.facebook', '{"en":"https://social.example.test/facebook"}'::jsonb, true),
  ('social.instagram', '{"en":"https://social.example.test/instagram"}'::jsonb, true),
  ('social.telegram', '{"en":"https://social.example.test/telegram"}'::jsonb, true),
  ('social.youtube', '{"en":""}'::jsonb, true),
  ('social.twitter', '{"en":""}'::jsonb, true),
  ('social.linkedin', '{"en":""}'::jsonb, true)
on conflict (key) do nothing;
