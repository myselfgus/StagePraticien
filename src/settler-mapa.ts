/**
 * Elementos das páginas do médico → componentes do SettlerUI (ver src/settler.ts). Página do médico (/area,
 * src/app.ts) e página de entrada (src/html.ts).
 */
import type { MapaSettler } from "./settler";

export const MAPA: MapaSettler = [
  // Button
  [".btn-linha:not(#nova)", "fg-btn fg-btn--outline"],
  ["#nova", "fg-btn fg-btn--graphite fg-btn--pill"],
  [".link-sair", "fg-btn fg-btn--ghost fg-btn--sm"],
  [".sug", "fg-btn fg-btn--outline fg-btn--sm"],
  [".btn-sm:not(.claro):not(.btn-ghost)", "fg-btn fg-btn--default fg-btn--sm"],
  [".btn-sm.claro, .btn.btn-ghost", "fg-btn fg-btn--outline fg-btn--sm"],
  [".btn:not(.btn-sm):not(.btn-ghost)", "fg-btn fg-btn--default fg-btn--lg"],
  [".acao, .link-mini", "fg-btn fg-btn--ghost fg-btn--sm"],
  // IconButton
  [".icone:not(.enviar)", "fg-btn fg-btn--ghost fg-btn--icon"],
  [".icone.enviar", "fg-btn fg-btn--default fg-btn--icon"],
  // Input
  [".field input, .field textarea", "fg-input"],
  [".field > label", "fg-field-label"],
  // Card
  [".cartao, .cal, .card", "fg-panel"],
  // NavItem
  [".cmd, .dia, .conv-item", "fg-nav-item"],
  // Chip
  [".anexo-chip, .editando", "fg-chip"],
  // ChatMessage
  [".msg-linha.medico > .bolha", "fg-msg-user"],
  [".msg-linha.agente > .bolha", "fg-msg-assistant"],
  // Composer
  [".caixa", "fg-composer-box fg-liquid-glass"],
  // Tipografia
  [".eyebrow, .painel-corpo h3", "fg-eyebrow"],
];
