// Native contract for grammar_jungle composition diversity.  The executable
// owns script loading and runs one real map; the remaining checks are bounded
// profile-resolution contracts and do not generate 128 maps.
(function() {
    var resultFile = new FileIO("mapgen_diversity_contracts.json", false);
    // Keep this list explicit: it is the contract for the currently supported
    // generic-jungle families, rather than a reflection of implementation data.
    var variants = ["inland_trails", "lake_basin", "river_valley",
        "river_fork_cliffs", "river_island_chain", "coastal_woods",
        "island_chain", "forest_labyrinth"];
    var riverVariants = {
        river_valley: true,
        river_fork_cliffs: true,
        river_island_chain: true
    };
    var checks = [];

    function check(ok, message) {
        if(!ok)
            throw new Error("MapGen diversity contract: " + message);
        checks.push(message);
    }

    function resolve(seed, name, overrides) {
        var merged = overrides || {
            Width: 72,
            Height: 56,
            AspectRatioPalette: []
        };
        if(!merged.hasOwnProperty("VisualComposition")) {
            merged = JSON.parse(JSON.stringify(merged));
            merged.VisualComposition = false;
        }
        return MapGen.Profiles.Resolve(name, merged,
            MapGen.Random.CreateSeeded(seed));
    }

    try {
        OpenFodder.start();
        // Legacy fixed-seed fixture coverage; the new picker has its own
        // behavioral contract and full live-batch validation.
        var legacyCampaignOptions = MapGen.Integration.CampaignOptions;
        MapGen.Integration.CampaignOptions = function() {
            var options = legacyCampaignOptions.call(this);
            options.Overrides = options.Overrides || {};
            if(!options.Overrides.hasOwnProperty("VisualComposition"))
                options.Overrides.VisualComposition = false;
            return options;
        };
        try { OpenFodder.createPhases(1, Scenario.Random); }
        finally { MapGen.Integration.CampaignOptions = legacyCampaignOptions; }

        var defaultsBefore = JSON.stringify(MapGen.Profiles.Profiles.grammar_jungle);
        var seen = {};
        var layoutsByVariant = {};
        var forestShapesByVariant = {};
        var riverCountsByVariant = {};
        var crossingCountsByVariant = {};
        var firstBySeed = {};
        for(var seed = 0; seed < 128; ++seed) {
            var profile = resolve(seed, "grammar_jungle");
            var repeat = resolve(seed, "grammar_jungle");
            var variant = profile.CompositionVariant || "";
            check(variants.indexOf(variant) >= 0,
                "seed " + seed + " selects a named jungle composition variant");
            check(JSON.stringify(profile) === JSON.stringify(repeat),
                "seed " + seed + " resolves deterministically");
            seen[variant] = true;
            if(!layoutsByVariant[variant]) layoutsByVariant[variant] = {};
            layoutsByVariant[variant][profile.LayoutTemplate || ""] = true;
            if(!forestShapesByVariant[variant]) forestShapesByVariant[variant] = {};
            forestShapesByVariant[variant][profile.ForestShape || ""] = true;
            if(!riverCountsByVariant[variant]) riverCountsByVariant[variant] = {};
            if(!crossingCountsByVariant[variant]) crossingCountsByVariant[variant] = {};
            check(typeof profile.MaxRiverCount === "number" &&
                profile.MaxRiverCount >= 0 && profile.MaxRiverCount <= 2,
                variant + " resolves a bounded river count");
            check(typeof profile.CrossingCount === "number" &&
                profile.CrossingCount >= 0 && profile.CrossingCount <= 4,
                variant + " resolves a bounded crossing count");
            riverCountsByVariant[variant][profile.MaxRiverCount] = true;
            crossingCountsByVariant[variant][profile.CrossingCount] = true;
            if(riverVariants[variant]) {
                check(profile.RiverChance === 1 && profile.MinRiverCount >= 1 &&
                    profile.MaxRiverCount >= profile.MinRiverCount,
                    variant + " preserves a realizable river floor");
                check(profile.CrossingCount >= 1,
                    variant + " preserves at least one crossing");
            }
            firstBySeed[seed] = variant;
        }
        for(var variantIndex = 0; variantIndex < variants.length; ++variantIndex)
            check(!!seen[variants[variantIndex]], "all eight jungle landscapes are reachable");
        for(var layoutVariantIndex = 0; layoutVariantIndex < variants.length; ++layoutVariantIndex)
            check(Object.keys(layoutsByVariant[variants[layoutVariantIndex]] || {}).length >= 2,
                variants[layoutVariantIndex] + " reaches multiple resolved layouts");
        var forestShapes = {};
        for(var shapeVariant in forestShapesByVariant) {
            if(!forestShapesByVariant.hasOwnProperty(shapeVariant)) continue;
            for(var shape in forestShapesByVariant[shapeVariant])
                forestShapes[shape] = true;
        }
        check(Object.keys(forestShapes).length === 4,
            "128 seeds reach all four forest shape modes");

        var explicit = {
            Width: 72,
            Height: 56,
            AspectRatioPalette: [],
            RiverChance: 0,
            TreeCoverage: 0.37,
            SpatialAnchorVariation: false,
            ForestLargeScaleFraction: 0.37,
            ForestShape: "belts",
            StructureCountVariation: false,
            GrammarStructureTargetMax: 4,
            LayoutTemplates: { classic: 1 }
        };
        for(var explicitSeed = 0; explicitSeed < 128; ++explicitSeed) {
            var selected = resolve(explicitSeed, "grammar_jungle", explicit);
            check(selected.RiverChance === 0 && selected.TreeCoverage === 0.37 &&
                selected.SpatialAnchorVariation === false && selected.ForestLargeScaleFraction === 0.37 &&
                selected.ForestShape === "belts" &&
                selected.StructureCountVariation === false && selected.GrammarStructureTargetMax === 4 &&
                selected.LayoutTemplate === "classic" && Object.keys(selected.LayoutTemplates).length === 1,
                "caller overrides win for seed " + explicitSeed);
        }

        var genericNames = ["grammar_jungle_maze", "grammar_jungle_neck",
            "grammar_jungle_river_crossing", "grammar_ice_maze", "grammar_ice_neck"];
        for(var nameIndex = 0; nameIndex < genericNames.length; ++nameIndex) {
            var generic = resolve(37, genericNames[nameIndex]);
            check(variants.indexOf(generic.CompositionVariant || "") < 0,
                genericNames[nameIndex] + " is not assigned a jungle diversity variant");
            check(generic.SpatialAnchorVariation !== true && generic.ForestLargeScaleFraction === undefined &&
                generic.JungleLandform === undefined && generic.ForestShape === undefined,
                genericNames[nameIndex] + " does not inherit generic spatial variation");
        }
        check(defaultsBefore === JSON.stringify(MapGen.Profiles.Profiles.grammar_jungle),
            "variant resolution leaves shared profile defaults unchanged");
        check(!resolve(0, "grammar_jungle", {ForestShape:"unknown"}).Validation.ok,
            "unknown forest shapes fail profile validation");
        check(!resolve(0, "grammar_jungle", {JungleLandform:"unknown"}).Validation.ok,
            "unknown landforms fail profile validation");

        var generated = Session.MapGenContext;
        check(!!generated && !!generated.Materialized &&
            !!generated.LiveValidation && generated.LiveValidation.ok === true,
            "the real generated context is materialized and live-valid");

        resultFile.writeLine(JSON.stringify({ok: true, checks: checks.length, variants: variants,
            seen: seen, layoutsByVariant: layoutsByVariant, forestShapes: forestShapes,
            riverCountsByVariant: riverCountsByVariant,
            crossingCountsByVariant: crossingCountsByVariant,
            sampleSeeds: firstBySeed, generated: true}));
    } finally {
        resultFile.close();
    }
})();
