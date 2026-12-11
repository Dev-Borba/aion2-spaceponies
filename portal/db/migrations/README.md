# Banco de dados

O portal usa o **mesmo PostgreSQL do bot** (`aion2-spaceponies`).

- Tabelas do bot (schema `public`): criadas e migradas pelo próprio bot na inicialização. O portal lê `shugo_schedule_cache` e lê/grava `shugo_alert_settings` (sempre com registro em `audit`, como o bot faz).
- Tabelas do portal (schema `portal`): criadas automaticamente pelo portal na primeira consulta (`src/lib/db.ts`). O arquivo `002_characters.sql` fica como referência para aplicar à mão, se preferir.
