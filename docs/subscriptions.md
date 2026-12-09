# Suscripciones — arquitectura (sin cobros activos)

Estado: **preparada, cobros desactivados.** Ninguna pantalla pide tarjeta ni simula pagos.

## Dónde vive cada cosa

| Pieza | Archivo |
|---|---|
| Catálogo de planes, precios, extras, prueba, gracia | `src/lib/billing/plans.ts` (única fuente) |
| Pruebas unitarias del catálogo y cálculos | `tests/unit/billing-plans.test.mjs` (`npm run test:unit`) |
| Pantalla del propietario | `src/app/(app)/settings/subscription/page.tsx` (`/settings/subscription`) |
| Capacidad concedida (servidor) | Firestore `entitlements/{ownerId}` — solo lectura para el dueño, **sin escritura desde el cliente** |
| Validación en servidor | `firestore.rules` → `withinMemberCapacity()` en `teams/{id}` |

## Planes (configurables en `PLAN_CATALOG`)

| Plan | Precio | Miembros | Equipos | Extra miembro | Extra equipo |
|---|---|---|---|---|---|
| Free | RD$0 | 3 | 1 | — | — |
| Pro | RD$299 | 10 | 3 | RD$50 | RD$100 |
| Business | RD$999 | 25 | ilimitados | RD$50 | — |

Reglas de conteo: solo cuentan los equipos que la cuenta **posee**; el propietario no cuenta como miembro; cada persona cuenta una vez aunque esté en varios equipos; las invitaciones pendientes no cuentan.

## Estados

`trialing`, `active`, `past_due` (dentro de `GRACE_PERIOD_DAYS`), `suspended`, `canceled`, `expired`, `pilot`. `effectivePlan()` decide qué capacidad aplica. **Nunca se borran datos**: al bajar de plan o vencer, solo se pausa añadir miembros/equipos.

## Interruptor

- Cliente: `NEXT_PUBLIC_TASKLYN_ENFORCE_LIMITS=true` (por defecto apagado → todo ilimitado).
- Reglas: mientras no exista `entitlements/{ownerId}` (o no tenga `maxTeamMembers`), los equipos son ilimitados. La comprobación se hace sobre el documento del equipo después de la escritura, así que dos aceptaciones simultáneas no pueden superar el cupo (probado en `tests/rules/team-invitations.test.mjs`).

## Para activar cobros (fase futura)

1. Elegir pasarela (la integración PayPal existente en `src/lib/paypal` y `src/app/api/paypal` no se ha tocado).
2. Un webhook del servidor (Admin SDK) escribe `entitlements/{ownerId}`: `plan`, `state`, `extraMembers`, `extraTeams`, `maxTeamMembers`, fechas, y registra facturas en `invoices`.
3. Límite de **número de equipos** por cuenta: requiere una ruta de servidor para crear equipos (las reglas no pueden contar documentos). Pendiente.
4. Almacenamiento por cuenta (`storageGb`): requiere contabilizar bytes en servidor (Cloud Function). Pendiente.
5. Activar el botón "Confirmar cambio" de `/settings/subscription`.
