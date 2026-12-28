---
description: Шари Clean у Caramel і dependency rule — хто кого імпортує
paths:
  - "src/**/*.ts"
  - "src/**/*.tsx"
---

## Шари

```
app  →  composition  →  infrastructure  →  application  →  domain
```

| Шар | Тека | Відповідає за | Не робить |
|---|---|---|---|
| `domain` | `src/domain/` | сутності, значення, бізнес-правила | жодних імпортів поза `domain`, жодних npm-пакетів чи `node:*` |
| `application` | `src/application/` | use cases, порти (`ports/*.ts`: інтерфейси, які реалізує infrastructure) | знання про SQLite, Next, HTTP, env |
| `infrastructure` | `src/infrastructure/` | адаптери портів: `sqlite/` (better-sqlite3), `config.ts` (єдине місце читання env) | бізнес-рішень, знання про Next чи HTTP |
| `composition` | `src/composition/` | збирає адаптери й use cases (`container.ts`) | бізнес-логіки |
| `app` | `src/app/`, `src/instrumentation.ts` | Next.js: сторінки, route handlers, мапінг результату use case у HTTP-статус; хук старту `register()` | SQL, прямих викликів адаптерів, бізнес-правил |

## Dependency rule

1. `domain` імпортує лише `domain`.
2. `application` імпортує `domain` і `application`.
3. `infrastructure` імпортує `domain`, `application` і `infrastructure`.
4. `composition` імпортує всі шари, крім `app`.
5. `app` імпортує лише `composition` і `app`. Прямий імпорт `infrastructure` чи `application` з route handler заборонений.
6. `better-sqlite3` імпортується лише в `infrastructure`. `next`, `react` і `react-dom` — лише в `app`.
7. `domain` і `application` не імпортують зовнішніх пакетів.
8. `process.env` читається лише в `src/infrastructure/config.ts`, один раз на старті через `bootstrap()`. Єдиний виняток — `process.env.NEXT_RUNTIME` у `src/instrumentation.ts`: це константа, яку Next підставляє під час збірки, а не конфіг.
9. Кожна нова таблиця в `migrations/` — `STRICT`.

Правила 1–7 закодовані в `tests/support/architecture-rules.ts`. Їх перевіряють `tests/architecture.test.ts`
(`make test`) і hook `.claude/hooks/check-layer-imports` (у момент Write/Edit). Змінюєш правило — змінюй цей файл
і `tests/support/architecture-rules.ts` разом.
Порушення цього правила — баг, навіть якщо код працює.
