// This is intentionally a server-only environment gate. No public flag is inferred.
export function isWizardInscriptionEnabled(env:Record<string,string|undefined>=process.env):boolean{
 return env.GM_CAMPAIGN_ENABLED==="true"
  && env.MCP_WIZARD_DOWNTIME_ENABLED==="true"
  && env.MCP_WIZARD_DOWNTIME_TASKS_ENABLED==="true"
  && env.MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED==="true"
  && env.MCP_WIZARD_INSCRIPTION_ENABLED==="true";
}
