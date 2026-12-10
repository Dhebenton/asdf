const coverageMapContainer = document.getElementById("coverage-map");

if (coverageMapContainer && window.maplibregl) {
  const coverageSection = document.getElementById("coverage-section");
  const estoniaBounds = [
    [21.7, 57.45],
    [28.25, 59.85],
  ];
  const tallinnVanOffset = 26;
  const coverageLocations = [
    {
      coordinates: [24.7536, 59.437],
      variant: "head-office",
      offset: [0, 0],
      label: "Tallinn",
      labelOffset: [tallinnVanOffset / 2, 0],
    },
    {
      coordinates: [24.7536, 59.437],
      variant: "service-van",
      offset: [tallinnVanOffset, 0],
    },
    {
      coordinates: [24.4971, 58.3859],
      variant: "service-van",
      offset: [0, 0],
      label: "Pärnu",
    },
    {
      coordinates: [26.729, 58.378],
      variant: "service-van",
      offset: [0, 0],
      label: "Tartu",
    },
  ];
  const coverageMapLeftContentReserve = 0.25;
  let coverageMapReady = false;
  const borderLightness = 15;
  let coverageMapResizeFrame;

  const getHorizontalContainerPadding = () => {
    const measurement = document.createElement("span");
    measurement.style.position = "absolute";
    measurement.style.visibility = "hidden";
    measurement.style.width = "var(--ch)";
    coverageSection.appendChild(measurement);

    const padding = Math.max(0, measurement.getBoundingClientRect().width);
    measurement.remove();

    return Math.round(padding);
  };

  const frameCoverageMap = () => {
    const sectionWidth = coverageSection.clientWidth;
    const horizontalContainerPadding = getHorizontalContainerPadding();
    const contentWidth = Math.max(
      0,
      sectionWidth - horizontalContainerPadding * 2,
    );

    const compact = window.innerWidth < 1080;
    coverageMap.fitBounds(estoniaBounds, {
      padding: compact ? 12 : {
        top: 0,
        right: horizontalContainerPadding,
        bottom: 0,
        left: Math.round(
          horizontalContainerPadding +
            contentWidth * coverageMapLeftContentReserve,
        ),
      },
      bearing: 0,
      pitch: 0,
      offset: compact ? [0, 0] : [Math.round(contentWidth * 0.05), 0],
      animate: false,
    });
  };

  const coverageMap = new maplibregl.Map({
    container: coverageMapContainer,
    style: "https://tiles.openfreemap.org/styles/dark",
    center: [24.75, 58.6],
    zoom: 6,
    bearing: 0,
    pitch: 0,
    scrollZoom: false,
    dragRotate: false,
    touchPitch: false,
    trackResize: true,
    attributionControl: {
      compact: false,
      customAttribution: "",
    },
    maplibreLogo: false,
  });

  coverageMap.touchZoomRotate.disableRotation();
  coverageMap.keyboard.disableRotation();

  const coverageMarkers = [];
  coverageLocations.forEach(({ coordinates, variant, offset, label, labelOffset = offset }) => {
    const pin = document.createElement("span");
    pin.className = `coverage-map-pin coverage-map-pin--${variant}`;
    pin.setAttribute("aria-hidden", "true");

    if (variant === "head-office") {
      const dot = document.createElement("span");
      dot.className = "coverage-map-pin__dot";
      pin.appendChild(dot);
    }

    const marker = new maplibregl.Marker({ element: pin, anchor: "bottom", offset })
      .setLngLat(coordinates)
      .addTo(coverageMap);
    coverageMarkers.push({ marker, offset });

    if (label) {
      const cityLabel = document.createElement("span");
      cityLabel.className = "coverage-map-city-label";
      cityLabel.textContent = label;
      cityLabel.setAttribute("role", "img");
      cityLabel.setAttribute("aria-label", label);

      const labelMarker = new maplibregl.Marker({ element: cityLabel, anchor: "top", offset: labelOffset })
        .setLngLat(coordinates)
        .addTo(coverageMap);
      coverageMarkers.push({ marker: labelMarker, offset: labelOffset, labelPin: pin });
    }
  });

  const updateMarkerOffsets = () => {
    const scale = window.innerWidth < 1080 ? Math.min(20, Math.max(16, window.innerWidth * 0.025)) / 24 : 1;
    coverageMarkers.forEach(({ marker, offset: [x, y], labelPin }) => {
      // Include the pin's layout offset as well as its projected map position.
      marker.setOffset([x * scale, y * scale + (labelPin?.offsetTop ?? 0)]);
    });
  };
  updateMarkerOffsets();

  coverageMap.on("style.load", () => {
    const visibleLayerIds = new Set([
      "background",
      "water",
      "boundary_country_z0-4",
      "boundary_country_z5-",
    ]);

    coverageMap.getStyle().layers.forEach((layer) => {
      if (!visibleLayerIds.has(layer.id)) {
        coverageMap.setLayoutProperty(layer.id, "visibility", "none");
      }
    });

    coverageMap.setPaintProperty("background", "background-color", "hsl(0, 0%, 9%)");
    coverageMap.setPaintProperty("water", "fill-color", "#0e0e0e");
    coverageMap.setPaintProperty("water", "fill-antialias", true);

    const countryBorderIds = ["boundary_country_z0-4", "boundary_country_z5-"];

    countryBorderIds.forEach((layerId) => {
      coverageMap.setPaintProperty(layerId, "line-color", `hsl(0, 0%, ${borderLightness}%)`);
      coverageMap.setPaintProperty(layerId, "line-width", 0.75);
      coverageMap.setPaintProperty(layerId, "line-blur", 0);
      coverageMap.setPaintProperty(layerId, "line-opacity", 1);
    });

    coverageMap.setFilter("boundary_country_z0-4", [
      "all",
      ["==", ["get", "admin_level"], 2],
      ["!", ["has", "claimed_by"]],
      ["!=", ["get", "maritime"], 1],
    ]);

    coverageMap.setFilter("boundary_country_z5-", [
      "all",
      ["==", ["get", "admin_level"], 2],
      ["!=", ["get", "maritime"], 1],
    ]);

    // Highlight Estonia without recolouring its lakes or surrounding sea.
    coverageMap.addSource("estonia-boundary", {
      type: "geojson",
      data: "https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/EST/ADM0/geoBoundaries-EST-ADM0_simplified.geojson",
      attribution: '<a href="https://www.geoboundaries.org/">geoBoundaries</a>',
    });
    coverageMap.addLayer({
      id: "estonia-land-highlight",
      type: "fill",
      source: "estonia-boundary",
      paint: { "fill-color": "hsl(0, 0%, 10.5%)", "fill-opacity": 1 },
    }, countryBorderIds[0]);

    // Water is painted above country borders so Lake Peipus stays uninterrupted.
    coverageMap.moveLayer("water");

    coverageMapReady = true;
    frameCoverageMap();
  });

  coverageMap.getCanvas().addEventListener(
    "click",
    () => {
      coverageMap.scrollZoom.enable();
    },
    { once: true },
  );

  window.addEventListener("resize", () => {
    window.cancelAnimationFrame(coverageMapResizeFrame);
    coverageMapResizeFrame = window.requestAnimationFrame(() => {
      coverageMap.resize();
      updateMarkerOffsets();

      if (coverageMapReady) {
        frameCoverageMap();
      }
    });
  });
}
