/**
 * Tool name sets by agent category.
 * Single source of truth — imported by both the chat route and the /agentes page.
 */

export const PLANNING_ONLY_TOOLS = new Set([
  "get_active_methodology",
  "list_my_athletes",
  "get_athlete_profile",
  "get_active_periodization",
  "summarize_microcycle",
  "propose_assignment",
  "propose_session",
  "propose_microcycle_plan",
  "list_recent_assignments",
  "get_mesocycle_targets",
  "cancel_proposals_in_batch",
]);

export const LIBRARY_ONLY_TOOLS = new Set([
  "create_library_piece",
  "create_library_session",
  "edit_ladder",
  "propose_family",
]);

export const MODIFICATION_TOOLS = new Set([
  "explain_workout",
  "progress_workout",
  "generate_variation",
  "modify_workout",
]);

export const SHARED_TOOLS = new Set(["search_workouts", "search_knowledge"]);
