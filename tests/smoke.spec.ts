import { test, expect } from "@playwright/test";

test.describe("ATLAS PRIME Smoke Suite", () => {
  test("homepage renders brand identity, hero search, and visitor counter", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("ATLAS PRIME");
    await expect(page.getByText("Discover. Analyze. Understand.", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /Explore the World/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Enter Intelligence Center/i })).toBeVisible();
    await expect(page.getByText("Quakes:")).toBeVisible();
    await expect(page.getByText("Kp:")).toBeVisible();
    await expect(page.locator("footer")).toContainText("visitors :");
    await expect(page.locator("footer")).toContainText("RainViewer Radar");
  });

  test("core routes load cleanly with HTTP 200", async ({ page }) => {
    const routes = [
      "/dashboard",
      "/globe",
      "/countries",
      "/news",
      "/weather",
      "/compare",
      "/satellites",
      "/analytics",
      "/assistant",
      "/about",
      "/auth",
    ];
    for (const route of routes) {
      const response = await page.goto(route);
      expect(response?.status(), `Route ${route}`).toBe(200);
      await expect(page.locator("main")).toBeVisible();
    }
  });

  test("SEO & PWA endpoints return valid responses", async ({ request }) => {
    for (const path of ["/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/opengraph-image"]) {
      const res = await request.get(path);
      expect(res.status(), `Endpoint ${path}`).toBe(200);
    }
  });

  test("public API routes return structured JSON", async ({ request }) => {
    const seismic = await request.get("/api/seismic?mag=2.5&period=day");
    expect(seismic.status()).toBe(200);
    const seismicJson = await seismic.json();
    expect(Array.isArray(seismicJson.data)).toBe(true);
    expect(seismicJson.meta?.source).toContain("USGS");

    const radar = await request.get("/api/radar");
    expect(radar.status()).toBe(200);
    const radarJson = await radar.json();
    expect(radarJson.meta?.source).toContain("RainViewer");

    const visitors = await request.get("/api/visitors");
    expect(visitors.status()).toBe(200);
    const visitorsJson = await visitors.json();
    expect(typeof visitorsJson.count).toBe("number");

    const hubs = await request.get("/api/weather/hubs");
    expect(hubs.status()).toBe(200);
    const hubsJson = await hubs.json();
    expect(Array.isArray(hubsJson.data)).toBe(true);
    expect(hubsJson.meta?.source).toContain("Open-Meteo");

    const grid = await request.get("/api/weather/grid?bbox=60,10,95,40");
    expect(grid.status()).toBe(200);
    const gridJson = await grid.json();
    expect(Array.isArray(gridJson.data?.points)).toBe(true);
    expect(gridJson.meta?.source).toContain("Open-Meteo");
  });

  test("compare page renders route map, share button, presets, and charts", async ({ page }) => {
    await page.goto("/compare");
    await expect(page.getByRole("heading", { name: /Compare Locations/i })).toBeVisible();
    await expect(page.getByText(/Great-Circle Distance/i)).toBeVisible();
    await expect(page.getByText(/Initial Bearing/i)).toBeVisible();
    await expect(page.getByText(/Est\. Direct Flight/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: /Geodesic Great-Circle Corridor/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /7-Day Precipitation Probability/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Share Link/i })).toBeVisible();
    await page.getByRole("button", { name: /Mumbai ↔ London/i }).click();
    await expect(page).toHaveURL(/aName=Mumbai/);
    await expect(page.getByRole("heading", { name: "Mumbai", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "London", exact: true })).toBeVisible();
  });

  test("command palette supports filters, coordinates jump, and arrow navigation", async ({ page }) => {
    await page.goto("/about");
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: /command palette/i });
    await expect(dialog).toBeVisible();
    await dialog.locator("input").fill("16.519, 80.623");
    await expect(dialog.getByText("Direct Coordinates Detected")).toBeVisible();
    await expect(dialog.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowDown");
    await expect(dialog.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
    await dialog.locator("input").fill("Compare");
    await expect(dialog.getByText("Compare Locations")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("dashboard shows world clocks, seismic/solar KPIs, map toggle, and 48-city weather", async ({ page, request }) => {
    const sw = await request.get("/api/space?only=weather");
    expect(sw.status()).toBe(200);
    const swJson = await sw.json();
    expect(swJson.meta?.source).toContain("NOAA");

    await page.goto("/dashboard");
    await expect(page.getByText(/Auto-refresh: 20s/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: /Live Alerts & Breaking Signals/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Briefing \.MD/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Briefing JSON/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Print \/ PDF/i })).toBeVisible();
    await expect(page.getByRole("region", { name: /world clocks/i })).toBeVisible();
    await expect(page.getByText(/India \(IST\)/i)).toBeVisible();
    await expect(page.getByText(/Earthquakes \(M2\.5\+ 24h\)/i)).toBeVisible();
    await expect(page.getByText("Solar Kp Index")).toBeVisible();
    await expect(page.getByRole("link", { name: "Live Radar", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /All 48 Cities/i })).toBeVisible();
    const seismicToggle = page.getByRole("button", { name: /^Seismic \(/i });
    await seismicToggle.click();
    await expect(seismicToggle).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: /Live Global Earthquakes/i })).toBeVisible();
    // Clicking a seismic card zooms the map and opens the epicenter details panel
    const firstQuakeBtn = page.locator('[aria-label="Recent seismic epicenters"] button').first();
    if (await firstQuakeBtn.isVisible()) {
      await firstQuakeBtn.click();
      await expect(page.getByRole("button", { name: /Reset Zoom/i })).toBeVisible();
      await expect(page.getByRole("link", { name: /USGS Report/i })).toBeVisible();
    }
  });

  test("news page supports tab URL sync, Saved Only, Refresh, and seismic table", async ({ page, request }) => {
    const apiRes = await request.get("/api/news?type=news");
    expect(apiRes.status()).toBe(200);
    expect(apiRes.headers()["cache-control"]).toContain("no-store");

    const indiaRes = await request.get("/api/news?type=news&region=India");
    expect(indiaRes.status()).toBe(200);
    const indiaJson = await indiaRes.json();
    expect(Array.isArray(indiaJson.data)).toBe(true);

    await page.goto("/news");
    await expect(page.getByText(/Auto-refresh: 20s/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Refresh/i })).toBeVisible();
    await expect(page.getByRole("group", { name: /Filter news by region/i })).toBeVisible();
    await expect(page.getByLabel("Filter by publisher source")).toBeVisible();
    await expect(page.getByRole("button", { name: /Saved Only/i })).toBeVisible();
    await page.getByRole("button", { name: /Seismic Activity/i }).click();
    await expect(page).toHaveURL(/tab=seismic/);
    await expect(page.getByText("· USGS Seismic Feed", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "M 2.5+" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Past 24h" })).toBeVisible();
  });

  test("analytics workbench supports chart toggle, CO2 metric, and URL state", async ({ page }) => {
    await page.goto("/analytics");
    await expect(page.getByRole("heading", { name: /Analytics Center/i })).toBeVisible();
    await expect(page.locator("#analytics-country-search")).toBeVisible();
    await expect(page.getByRole("button", { name: /Share Link/i })).toBeVisible();
    await page.locator("#analytics-metric").selectOption("co2PerCapita");
    await expect(page).toHaveURL(/metric=co2PerCapita/);
    await page.getByRole("button", { name: "Bar" }).click();
    await expect(page).toHaveURL(/chart=bar/);
    await page.getByRole("button", { name: "Asia", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Global Rankings \(Asia/i })).toBeVisible();
  });

  test("weather hub displays global station grid, unit toggle, and radar controls", async ({ page }) => {
    const cartoRequests: string[] = [];
    const badZoomRadarRequests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("cartocdn.com")) cartoRequests.push(url);
      if (url.includes("tilecache.rainviewer.com")) {
        const m = url.match(/\/(?:256|512)\/(\d+)\//);
        if (m && Number(m[1]) > 7) badZoomRadarRequests.push(url);
      }
    });
    await page.goto("/weather");
    await expect(page.getByRole("heading", { name: /Global Hub Weather & Live Radar/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "°F", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "°F", exact: true }).click();
    await expect(page.getByRole("button", { name: "°F", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: /Global Weather Hubs/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Global$/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "NEXRAD", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Clouds", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Wind", exact: true }).first()).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Rain FX", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sat Precip", exact: true })).toBeVisible();
    const hubMetricGroup = page.getByRole("group", { name: /Hub map color metric/i });
    await expect(hubMetricGroup.getByRole("button", { name: "Temp", exact: true })).toHaveAttribute("aria-pressed", "true");
    await hubMetricGroup.getByRole("button", { name: "US AQI", exact: true }).click();
    await expect(hubMetricGroup.getByRole("button", { name: "US AQI", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /^streets$/i }).first().click();
    await expect(page.getByRole("button", { name: /^streets$/i }).first()).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/Streets © Esri/i).first()).toBeVisible();
    await page.getByRole("button", { name: /^satellite$/i }).first().click();
    await expect(page.getByRole("button", { name: /^satellite$/i }).first()).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/Imagery © Esri/i).first()).toBeVisible();
    const opacitySlider = page.getByLabel("Radar overlay opacity");
    await expect(opacitySlider).toHaveAttribute("min", "0");
    await expect(opacitySlider).toHaveAttribute("max", "1");
    await opacitySlider.fill("0.25");
    await expect(page.getByText("Opacity 25%")).toBeVisible();
    // Zoom in repeatedly and confirm RainViewer tiles never exceed native zoom 7
    const zoomIn = page.locator(".maplibregl-ctrl-zoom-in").first();
    if (await zoomIn.isVisible()) {
      for (let i = 0; i < 4; i++) {
        await zoomIn.click();
        await page.waitForTimeout(120);
      }
    }
    expect(cartoRequests).toEqual([]);
    expect(badZoomRadarRequests).toEqual([]);

    // Deep-linked area search zoom (e.g. PIN code / city scale) opens zoomed in
    await page.goto("/weather?lat=16.5192&lng=80.6238&name=Vijayawada&zoom=12.0");
    await expect(page.getByText("Z12.0")).toBeVisible({ timeout: 15_000 });
  });

  test("satellites center renders NOAA space weather, orbit track, and GPS tab", async ({ page, request }) => {
    const spaceRes = await request.get("/api/space?group=stations");
    expect(spaceRes.status()).toBe(200);
    const spaceJson = await spaceRes.json();
    expect(spaceJson.spaceWeather?.meta?.source).toContain("NOAA");
    expect(Array.isArray(spaceJson.orbitTrack?.data)).toBe(true);

    await page.goto("/satellites");
    await expect(page.getByRole("heading", { name: /Satellites & Space Exploration/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Live Space Weather/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /95-Min Predicted Ground Track/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "GPS Constellation", exact: true })).toBeVisible();
    await expect(page.getByLabel("Sort satellite catalog")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Upcoming Space Missions/i })).toBeVisible();
  });

  test("assistant grounds seismic/solar/hub queries and about lists live sources", async ({ page, request }) => {
    const res = await request.post("/api/assistant", {
      data: { message: "Check earthquakes today, solar wind Kp index, and hottest hub AQI" },
    });
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(typeof json.reply).toBe("string");
    const labels = (json.citations ?? []).map((c: { label: string }) => c.label).join(" ");
    expect(labels).toMatch(/USGS|NOAA|Open-Meteo/);

    await page.goto("/assistant");
    await expect(page.getByRole("button", { name: /Clear Chat/i })).toBeVisible();
    await expect(page.getByText(/Live Context Feeds:/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /earthquakes or tsunami alerts/i })).toBeVisible();

    await page.goto("/about");
    await expect(page.getByText("USGS Earthquake Hazards Program")).toBeVisible();
    await expect(page.getByText("NOAA SWPC Space Weather")).toBeVisible();
    await expect(page.getByText("RainViewer Public Radar")).toBeVisible();
    await expect(page.getByText("NASA GIBS IMERG")).toBeVisible();
    await expect(page.getByText("UN/EC GDACS Global Disaster Alerts")).toBeVisible();
  });

  test("countries directory and detail page render KPIs, density, CO2, and quick links", async ({ page }) => {
    await page.goto("/countries");
    await expect(page.getByRole("heading", { name: /Explore Nations/i })).toBeVisible();
    await expect(page.getByText("Combined Population")).toBeVisible();
    await expect(page.getByRole("button", { name: /Export CSV/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /UN Members Only/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Saved Only/i })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Countries data table" }).getByRole("button", { name: /Density/i })
    ).toBeVisible();

    await page.goto("/countries/IND");
    await expect(page.getByRole("heading", { name: "India", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: /GDP per Capita \(USD\)/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /CO₂ Emissions per Capita/i })).toBeVisible();
    await expect(page.getByRole("link", { name: "Compare", exact: true })).toBeVisible();
  });

  test("auth watchlist shows saved weather cities and export JSON", async ({ page }) => {
    await page.goto("/auth");
    await expect(page.getByRole("heading", { name: /Saved Weather Cities/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Export JSON/i })).toBeVisible();
    const paletteBtn = page.getByRole("button", { name: /Open command palette/i });
    await expect(paletteBtn).toBeVisible();
    await paletteBtn.click();
    const dialog = page.getByRole("dialog", { name: /command palette/i });
    await expect(dialog.getByText("Seismic Activity (USGS)")).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("global alert center API and header drawer work end-to-end", async ({ page, request }) => {
    const res = await request.get("/api/alerts");
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toContain("no-store");
    const json = await res.json();
    expect(Array.isArray(json.data)).toBe(true);
    expect(json.data.length).toBeLessThanOrEqual(20);
    expect(json.pageSize).toBe(20);
    expect(typeof json.totalAlerts).toBe("number");
    expect(typeof json.totalPages).toBe("number");
    expect(Array.isArray(json.latestNews)).toBe(true);
    expect(json.refreshIntervalSec).toBe(20);
    expect(typeof json.meta?.source).toBe("string");

    if (json.totalPages > 1) {
      const page2Res = await request.get("/api/alerts?page=1");
      expect(page2Res.status()).toBe(200);
      const page2Json = await page2Res.json();
      expect(page2Json.page).toBe(1);
      expect(page2Json.data.length).toBeLessThanOrEqual(20);
      expect(page2Json.data.length).toBeGreaterThan(0);
    }

    await page.goto("/about");
    const bell = page.getByRole("button", { name: /Global Alert Center/i });
    await expect(bell).toBeVisible();
    await bell.click();
    const drawer = page.getByRole("dialog", { name: /Global Alert Center/i });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText(/Auto-refresh: 20s/i)).toBeVisible();
    await expect(drawer.getByRole("tab", { name: /Active Alerts/i })).toHaveAttribute("aria-selected", "true");
    await expect(drawer.getByRole("button", { name: /All \(/i })).toBeVisible();
    await expect(drawer.getByRole("button", { name: "MD", exact: true })).toBeVisible();
    await expect(drawer.getByRole("button", { name: "JSON", exact: true })).toBeVisible();
    if (json.totalPages > 1) {
      const nextBtn = drawer.getByRole("button", { name: /Next 20/i });
      await expect(nextBtn).toBeVisible();
      await nextBtn.click();
      await expect(drawer.getByText(/Batch 2 of/i)).toBeVisible();
    }
    const newsTab = drawer.getByRole("tab", { name: /Verified News/i });
    await newsTab.click();
    await expect(newsTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
  });

  test("countries choropleth toggles update mode and legend", async ({ page }) => {
    await page.goto("/countries");
    const modeGroup = page.getByRole("group", { name: /Map color mode/i });
    await expect(modeGroup.getByRole("button", { name: "Population", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await modeGroup.getByRole("button", { name: "Density", exact: true }).click();
    await expect(modeGroup.getByRole("button", { name: "Density", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByLabel("density legend")).toContainText("150–400");
    await modeGroup.getByRole("button", { name: "Region", exact: true }).click();
    await expect(page.getByLabel("region legend")).toContainText("Asia");
    await modeGroup.getByRole("button", { name: "Pins", exact: true }).click();
    await expect(page.getByText(/country markers/i)).toBeVisible();
    const baseGroup = page.getByRole("group", { name: /Map basemap style/i });
    await baseGroup.getByRole("button", { name: "Satellite", exact: true }).click();
    await expect(baseGroup.getByRole("button", { name: "Satellite", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/Imagery © Esri/i)).toBeVisible();
    await baseGroup.getByRole("button", { name: "Streets", exact: true }).click();
    await expect(baseGroup.getByRole("button", { name: "Streets", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/OpenFreeMap|Streets © Esri/i)).toBeVisible({ timeout: 10_000 });
  });

  test("2026 maps metadata API returns verified vector planet snapshot", async ({ request }) => {
    const metaRes = await request.get("/api/maps/meta");
    expect(metaRes.status()).toBe(200);
    const metaJson = await metaRes.json();
    expect(typeof metaJson.imagerySource).toBe("string");
    expect(typeof metaJson.streetsSource).toBe("string");
    expect(["LIVE", "UNAVAILABLE"]).toContain(metaJson.status);
    if (metaJson.status === "LIVE") {
      expect(metaJson.osmVectorSnapshot).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  test("globe precision inspector renders inline live weather and AQI strip", async ({ page }) => {
    await page.goto("/globe?lat=16.519&lng=80.623&name=Vijayawada");
    const globeSurface = page.getByRole("group", { name: /3D Globe surface style/i });
    await expect(globeSurface.getByRole("button", { name: "Atlas Globe", exact: true })).toHaveAttribute("aria-pressed", "true");
    await globeSurface.getByRole("button", { name: "Satellite Globe", exact: true }).click();
    await expect(globeSurface.getByRole("button", { name: "Satellite Globe", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Street / Satellite", exact: true })).toBeVisible();
    await expect(page.getByText(/Live Weather & AQI/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/16\.519000°, 80\.623000°/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Compare", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Copy Coords/i })).toBeVisible();

    // Returning from Street / Satellite to 3D Globe with an open area stays on 3D Globe
    await page.getByRole("button", { name: "Street / Satellite", exact: true }).click();
    await expect(page.getByRole("button", { name: /Return to 3D Globe/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Satellite + Labels", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "2026 Vector (3D)", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "2026 Vector Dark", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "3D Globe", exact: true }).click();
    await page.waitForTimeout(2500);
    await expect(page.getByRole("button", { name: "3D Globe", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: /Return to 3D Globe/i })).toBeHidden();
  });

  test.describe("Earth Explorer search scrolling", () => {
    test.use({ serviceWorkers: "block" });

    test("sidebar location search renders inline scrollable results without clipping", async ({ page }) => {
      await page.route(/\/api\/location\/search/, async (route) => {
        const results = Array.from({ length: 8 }, (_, idx) => ({
          id: `mock-loc-${idx}`,
          name: `Test Village ${idx + 1}`,
          displayName: `Test Village ${idx + 1}, Vijayawada Mandal, Andhra Pradesh, India`,
          formattedAddress: `Test Village ${idx + 1}, Vijayawada Urban Mandal, NTR District, Andhra Pradesh, 52000${idx}, India`,
          locality: `Test Village ${idx + 1}`,
          mandal: "Vijayawada Urban Mandal",
          district: "NTR District",
          state: "Andhra Pradesh",
          country: "India",
          countryCode: "IN",
          postalCode: `52000${idx}`,
          lat: 16.519 + idx * 0.01,
          lng: 80.623 + idx * 0.01,
          precision: "VILLAGE_CENTROID",
          precisionLabel: "Village Centroid",
          uncertaintyRadiusMeters: 600,
          source: "OpenStreetMap Nominatim",
        }));
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            query: "Test Village",
            results,
            providersStatus: [{ provider: "Nominatim", status: "LIVE", resultCount: results.length }],
          }),
        });
      });

      await page.goto("/globe");
      await page.locator("#precision-location-input").fill("Test Village");
      const listbox = page.locator("#precision-location-listbox");
      await expect(listbox).toBeVisible();
      await expect(listbox.getByText("8 matching locations")).toBeVisible();
      await expect(listbox.getByText(/Scroll for more/i)).toBeVisible();
      const layoutInfo = await listbox.evaluate((el) => {
        const style = window.getComputedStyle(el);
        return {
          position: style.position,
          overflowY: style.overflowY,
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
        };
      });
      expect(layoutInfo.position).toBe("relative");
      expect(layoutInfo.overflowY).toBe("auto");
      expect(layoutInfo.scrollHeight).toBeGreaterThan(layoutInfo.clientHeight);
      await listbox.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      const scrolled = await listbox.evaluate((el) => el.scrollTop);
      expect(scrolled).toBeGreaterThan(0);
      await expect(listbox.getByText("Test Village 8", { exact: true })).toBeVisible();
    });
  });

  test("settings preferences, alert rules, tectonic plates, and orbital overlays work", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: /Preferences & Alert Rules/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Enable Browser Alerts/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Rules ACTIVE/i })).toBeVisible();
    await page.getByRole("button", { name: /60s/i }).click();
    await expect(page.getByRole("button", { name: /60s/i })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /20s/i }).click();

    await page.goto("/satellites");
    await expect(page.getByRole("button", { name: "Day / Night", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "ISS Footprint", exact: true })).toHaveAttribute("aria-pressed", "true");

    await page.goto("/news?tab=seismic");
    await expect(page.getByRole("button", { name: "Past 30d", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tectonic Plates", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("group", { name: /Filter earthquakes by depth/i })).toBeVisible();

    await page.goto("/assistant");
    await expect(page.getByRole("button", { name: /Export \.MD/i })).toBeVisible();
  });

  test("responsive layout has zero horizontal overflow across mobile, tablet, and desktop", async ({ page }) => {
    const viewports = [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ];
    const routes = ["/", "/dashboard", "/news", "/weather", "/satellites", "/globe?lat=16.519&lng=80.623&name=Vijayawada"];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of routes) {
        await page.goto(route);
        await page.waitForTimeout(300);
        const metrics = await page.evaluate(() => {
          const header = document.querySelector("header");
          return {
            overflow: Math.max(
              document.documentElement.scrollWidth - window.innerWidth,
              document.body.scrollWidth - window.innerWidth
            ),
            headerHeight: header ? Math.round(header.getBoundingClientRect().height) : 0,
          };
        });
        expect(metrics.overflow, `Horizontal overflow on ${route} at ${vp.width}px`).toBeLessThanOrEqual(1);
        expect(metrics.headerHeight, `Header height on ${route} at ${vp.width}px`).toBeLessThanOrEqual(72);
      }
    }
  });
});

