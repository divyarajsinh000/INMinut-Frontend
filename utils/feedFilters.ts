// Keep the existing filter sheet's two distinct choices:
// "" means every city; null means the user explicitly chose "My preferred cities".
export const ALL_FEED_CITIES = "";

export type FeedLocation = {
  cityId: string | null;
  stateId: string | null;
};

export const allFeedLocation = (): FeedLocation => ({
  cityId: ALL_FEED_CITIES,
  stateId: null,
});

export function categoryTabLocation(
  location: FeedLocation,
  categoryId: string | null,
): FeedLocation {
  // Returning to the All News tab clears any temporary geographic restriction.
  return categoryId === null ? allFeedLocation() : location;
}

export function resolveFeedCityIds(
  location: FeedLocation,
  preferredCityIds: readonly string[],
  cities: readonly { _id: string; state?: { _id: string } }[],
): string[] {
  const ids = location.stateId
    ? cities.filter(city => city.state?._id === location.stateId).map(city => city._id)
    : location.cityId === null
      ? preferredCityIds
      : location.cityId
        ? [location.cityId]
        : [];

  return [...new Set(ids.filter(Boolean))].sort();
}
