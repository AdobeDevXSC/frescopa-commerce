import { getSession, priceBookFor } from '../../scripts/account.js';

/**
 * Turns the persona sheet plus the live demo session into what the Profile tab shows.
 * Guests see an anonymous profile; members see the persona; any other signed-in
 * shopper keeps their own name and email.
 * @param {Array<{key: string, value: string}>} rows persona rows from the data sheet
 * @param {object|null} session result of getSession()
 */
export default function resolveProfile(rows = [], session = getSession()) {
  const persona = {};
  rows.forEach(({ key, value }) => { persona[key] = value; });
  const shopper = session?.shopper;
  const group = shopper?.group === 'member' ? 'member' : 'guest';

  const state = {
    status: shopper ? 'Signed in' : 'Guest',
    group,
    priceBook: priceBookFor(shopper?.group),
    signedIn: Boolean(shopper),
  };

  if (!shopper) {
    return { state, profile: { ecid: persona.ecid } };
  }
  if (group === 'member') {
    return {
      state,
      profile: {
        ...persona,
        name: shopper.name || persona.name,
        email: shopper.email || persona.email,
      },
    };
  }
  return {
    state,
    profile: { ecid: persona.ecid, name: shopper.name, email: shopper.email },
  };
}
