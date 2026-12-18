// Turns the copy counts of one title into one of the five labels of spec section 5.6.
// The counts come from the view v_title_availability; nothing here is stored.
export function describeAvailability(availability) {
  const { total = 0, lend_total = 0, lend_available = 0, out_of_service = 0 } = availability || {};

  if (total <= 0) return "none";
  if (out_of_service >= total) return "unavailable";
  if (lend_available > 0) return "available";
  if (lend_total > 0) return "out";
  return "reference";
}
