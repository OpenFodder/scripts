// Bounded native-host contract for campaign map proportions.  This does not
// generate maps; the executable runner may invoke it alongside a normal save.
(function() {
    var resultFile = new FileIO("mapgen_proportion_contracts.json", false);
    var checks = [];

    function check(ok, message) {
        if(!ok)
            throw new Error("MapGen proportion contract: " + message);
        checks.push(message);
    }

    try {
        OpenFodder.start();
        OpenFodder.createPhases(1, Scenario.Random);

        var presets = [[56, 44], [72, 56], [96, 72], [128, 96]];
        var choicesByPreset = {};
        for(var preset = 0; preset < presets.length; ++preset) {
            choicesByPreset[preset] = {};
            var requestedArea = presets[preset][0] * presets[preset][1];
            for(var seed = 0; seed < 128; ++seed) {
                var first = MapGen.Integration.CampaignMapDimensions(
                    presets[preset][0], presets[preset][1], seed);
                var repeat = MapGen.Integration.CampaignMapDimensions(
                    presets[preset][0], presets[preset][1], seed);
                var areaError = Math.abs(first.area - requestedArea) / requestedArea;
                check(first.Width >= 32 && first.Height >= 32 &&
                    first.Width <= 160 && first.Height <= 160,
                    "preset " + preset + " seed " + seed + " stays in dimension bounds");
                check(first.ratio <= 2.2 && first.ratio >= (1 / 2.2),
                    "preset " + preset + " seed " + seed + " stays in aspect bounds");
                check(areaError <= 0.03,
                    "preset " + preset + " seed " + seed + " preserves requested area");
                check(JSON.stringify(first) === JSON.stringify(repeat),
                    "preset " + preset + " seed " + seed + " is deterministic");
                choicesByPreset[preset][first.choice] = true;
            }
            check(Object.keys(choicesByPreset[preset]).length >= 3,
                "preset " + preset + " reaches multiple orientation choices");
            check(choicesByPreset[preset]["2"] && choicesByPreset[preset]["4"],
                "preset " + preset + " reaches portrait and portrait-elongated orientations");
        }
        check(MapGen.Integration.CampaignProfileOwnsMapSize("grammar_jungle_xl"),
            "authored XL profile retains ownership of map size");
        check(!MapGen.Integration.CampaignProfileOwnsMapSize("grammar_jungle"),
            "generic jungle accepts campaign proportions");

        var savedMapSizeExplicit = Settings.RandomMap.MapSizeExplicit;
        var savedPresetSeed = Settings.RandomMap.Seed;
        var preset = MapGen.Integration.CampaignMapDimensions(72, 56, 0);
        var selectedPreset = {Width: 72, Height: 56};
        try {
            Settings.RandomMap.MapSizeExplicit = true;
            Settings.RandomMap.Seed = 0;
            MapGen.Integration.ApplyCampaignMapProportion(selectedPreset, "grammar_jungle");
        } finally {
            Settings.RandomMap.MapSizeExplicit = savedMapSizeExplicit;
            Settings.RandomMap.Seed = savedPresetSeed;
        }
        check(selectedPreset.Width === preset.Width && selectedPreset.Height === preset.Height,
            "an explicitly selected preset still receives deterministic proportions");

        var explicitContext = MapGen.Context.Create({Seed: 913640001,
            ProfileName: "grammar_jungle", Overrides: {
                Width: 61, Height: 47, AspectRatioPalette: [],
                RegionalComposition: false
            }});
        check(explicitContext.Width === 61 && explicitContext.Height === 47,
            "explicit caller dimensions remain exact through Context.Create");

        var savedEnabled = Settings.RandomMap.Enabled;
        var savedProfileName = Settings.RandomMap.ProfileName;
        var savedWidth = Settings.Width;
        var savedHeight = Settings.Height;
        var savedSeed = Settings.RandomMap.Seed;
        var savedProfile = Settings.RandomMap.Profile;
        var savedCampaignMapSizeExplicit = Settings.RandomMap.MapSizeExplicit;
        try {
            Settings.RandomMap.Enabled = true;
            Settings.RandomMap.ProfileName = "grammar_jungle";
            Settings.RandomMap.MapSizeExplicit = false;
            Settings.RandomMap.Seed = 0;
            Settings.Width = 72;
            Settings.Height = 56;
            var campaign = MapGen.Integration.CampaignOptions();
            var expected = MapGen.Integration.CampaignMapDimensions(72, 56, 0);
            check(campaign.Overrides.Width === expected.Width &&
                campaign.Overrides.Height === expected.Height,
                "campaign options apply the selected proportions");
            Settings.RandomMap.ProfileName = "grammar_jungle_xl";
            var authored = MapGen.Integration.CampaignOptions();
            check(authored.Overrides.Width === undefined && authored.Overrides.Height === undefined,
                "authored profile dimensions remain owned by the profile");
        } finally {
            Settings.RandomMap.Enabled = savedEnabled;
            Settings.RandomMap.ProfileName = savedProfileName;
            Settings.RandomMap.Profile = savedProfile;
            Settings.RandomMap.MapSizeExplicit = savedCampaignMapSizeExplicit;
            Settings.RandomMap.Seed = savedSeed;
            Settings.Width = savedWidth;
            Settings.Height = savedHeight;
        }

        resultFile.writeLine(JSON.stringify({ok: true, checks: checks.length,
            orientationChoices: choicesByPreset}));
    } finally {
        resultFile.close();
    }
})();
