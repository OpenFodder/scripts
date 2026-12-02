// Native-host cross-biome contract. The executable runner supplies one real
// accepted map; the remaining checks exercise deterministic profile/context
// APIs without generating additional terrain.
(function() {
    var resultFile = new FileIO("mapgen_biome_contracts.json", false);
    var checks = [];

    function check(ok, message) {
        if(!ok) throw new Error("MapGen biome contract: " + message);
        checks.push(message);
    }

    function context(seed, name, overrides, gameMode) {
        var base = overrides || {Width: 72, Height: 56, AspectRatioPalette: []};
        if(!base.hasOwnProperty("VisualComposition")) {
            base = JSON.parse(JSON.stringify(base));
            base.VisualComposition = false;
        }
        var profile = MapGen.Profiles.Resolve(name, base,
            MapGen.Random.CreateSeeded(seed));
        return MapGen.Context.Create({Seed: seed, Profile: profile,
            GameMode: gameMode || MapGen.Context.GameModes.Campaign()});
    }

    try {
        OpenFodder.start();
        // Legacy fixture coverage intentionally opts out of the new visual
        // composition picker; MapGenVisualCompositionContracts covers it.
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

        var generated = Session.MapGenContext;
        check(!!generated && generated.Materialized && generated.LiveValidation &&
            generated.LiveValidation.ok === true,
            "real generated map is materialized and live-valid");
        if(generated.Profile && (generated.Profile.Name === "grammar_beach" ||
            generated.ConceptId === "ice_regional"))
            check(!!generated.RegionalPlan,
                "generic generated cross-biome profile has a regional plan");

        var live = generated.GrammarLiveTerrain;
        if(live && generated.Profile.Name === "grammar_beach" && generated.RegionalPlan) {
            check(live.beachTemplate === "joined_east_coast" || live.beachTemplate === "joined_south_coast",
                "generic beach uses only supported shoreline directions");
            check(live.beach && live.beach.coast > 0, "beach plan retains an actual sand band");
            var depths = live.beachComposedDepths, widths = live.beachComposedWidths;
            var legalContour = depths && depths.length > 0 && widths && widths.length === depths.length;
            for(var di = 0; legalContour && di < depths.length; ++di) {
                if(depths[di] < 1 || widths[di] < 3 || widths[di] > 7 ||
                    (di > 0 && (depths[di] < depths[di - 1] || depths[di] > depths[di - 1] + 1)))
                    legalContour = false;
            }
            check(legalContour, "beach contour keeps supported monotone one-cell joins");
            var coast = generated.RegionalPlan.coast;
            check(coast && (coast.form === "corner" || coast.start === 0),
                "a coast entering deeper than a corner starts at the map boundary");
        }
        var interiorBodies = live && live.interiorWaterBodies;
        if(generated.ConceptId === "ice_regional") {
            var iceMap = generated.IntentMap, iceStyle = generated.IntentStyleContract;
            var cliff = iceStyle && iceStyle.cliff;
            check(iceStyle && iceStyle.waterCells > 0,
                "regional ice retains authored water alongside its routes");
            if(cliff) {
                var cliffSafe = true, stairsOpen = true, IT = MapGen.Intent.Terrain;
                for(var cy = cliff.top - 3; cy <= cliff.top + 6; ++cy)
                    for(var cx = 0; cx < iceMap.width; ++cx)
                        if(iceMap.terrain[cy * iceMap.width + cx] === IT.WATER) cliffSafe = false;
                for(var stairY = cliff.top; stairY < cliff.top + 4; ++stairY)
                    for(var stairX = cliff.crossing.x - 1; stairX <= cliff.crossing.x + 1; ++stairX) {
                        var stairCell = stairY * iceMap.width + stairX;
                        if(iceMap.terrain[stairCell] !== IT.LAND ||
                            !(iceMap.movement[stairCell] & MapGen.Intent.Movement.CROSSING)) stairsOpen = false;
                    }
                check(cliffSafe, "mixed ice keeps a dry apron between water and the cliff");
                check(stairsOpen, "mixed ice retains the complete three-column stair crossing");
                var regionalSitesClear = true, iceRegions = generated.RegionalPlan.regions;
                for(var iri = 0; iri < iceRegions.length; ++iri) {
                    var ir = iceRegions[iri], ip = ir.point;
                    if(ip.x < ir.x || ip.x >= ir.x + ir.w || ip.y < ir.y || ip.y >= ir.y + ir.h ||
                        (ip.y >= cliff.top - 7 && ip.y <= cliff.top + 10)) regionalSitesClear = false;
                }
                check(regionalSitesClear, "mixed ice anchors fit their regions outside the cliff reservation");
            }
        }
        if(live && interiorBodies && interiorBodies.length) {
            var aggregateWet = 0;
            for(var bodyIndex = 0; bodyIndex < interiorBodies.length; ++bodyIndex) {
                var body = interiorBodies[bodyIndex], bounds = body.bounds, wet = 0;
                check(!!bounds && body.cells >= 10 && body.shape,
                    "lagoon body has bounded shape metadata");
                for(var wp = 0; wp < live.waterPoints.length; ++wp) {
                    var point = live.waterPoints[wp];
                    if(point.x < bounds.minX || point.x > bounds.maxX ||
                        point.y < bounds.minY || point.y > bounds.maxY) continue;
                    check(MapGen.Layers.Get(generated.Layers.water, point.x, point.y, 0) &&
                        !MapGen.Layers.Get(generated.Layers.crossing, point.x, point.y, 0),
                        "lagoon cell remains water without an invented crossing: " + point.x + "," + point.y);
                    ++wet;
                }
                check(wet === body.cells, "lagoon body water count matches metadata");
                aggregateWet += wet;
                var shapeFits = true, layer = generated.Layers.water;
                for(var sy = bounds.minY; sy <= bounds.maxY; ++sy)
                    for(var sx = bounds.minX; sx <= bounds.maxX; ++sx) {
                        var neighbours = MapGen.Layers.Get(layer, sx - 1, sy, 0) +
                            MapGen.Layers.Get(layer, sx + 1, sy, 0) +
                            MapGen.Layers.Get(layer, sx, sy - 1, 0) +
                            MapGen.Layers.Get(layer, sx, sy + 1, 0);
                        if(MapGen.Layers.Get(layer, sx, sy, 0) ? neighbours < 2 : neighbours > 2)
                            shapeFits = false;
                    }
                check(shapeFits, "lagoon body has no unsupported three-sided caps");
            }
            check(aggregateWet === live.interiorWaterCells && aggregateWet >= 10,
                "all enclosed lagoon bodies survive materialization intact");
        }

        function routeWaterCase(hasRegionalPlan) {
            var c = context(7123, "grammar_beach", {
                Width: 56, Height: 44, AspectRatioPalette: [], RegionalComposition: false
            });
            var layers = c.Layers, route = MapGen.Layers.Owner.ROUTE;
            if(hasRegionalPlan) c.RegionalPlan = {version: 2};
            var y = 20, points = hasRegionalPlan ? [
                {x: 12, kind: "river"},
                {x: 20, kind: "river_branch"},
                {x: 28, kind: "pond"}
            ] : [{x: 40, kind: "river_branch"}];
            c.Rivers = [];
            for(var pointIndex = 0; pointIndex < points.length; ++pointIndex) {
                var point = points[pointIndex];
                MapGen.Layers.Set(layers.owner, point.x, y, route);
                MapGen.Layers.Set(layers.water, point.x, y, 1);
                c.Rivers.push({kind: point.kind, width: 1,
                    points: [{x: point.x, y: y}]});
            }
            MapGen.Layout.Rivers.ProtectReservedRoute(c);
            var result = [];
            for(var resultIndex = 0; resultIndex < points.length; ++resultIndex)
                result.push(MapGen.Layers.Get(layers.water, points[resultIndex].x, y, 0));
            return result;
        }
        check(MapGen.Layout && MapGen.Layout.Rivers &&
            MapGen.Layout.Rivers.ProtectReservedRoute,
            "river route protection API is available");
        var regionalRouteWater = routeWaterCase(true);
        check(regionalRouteWater[0] === 1 && regionalRouteWater[1] === 1 &&
            regionalRouteWater[2] === 0,
            "regional main and branch preserve route intersections while pond clears");
        check(routeWaterCase(false)[0] === 0,
            "nonregional branch is cleared from the route");

        var crossingCase = {Crossings: [{x: 20, y: 20, axis: "vertical", length: 6, halfWidth: 1}]};
        var rivers = MapGen.Layout.Rivers;
        check(!rivers.TributaryAvoidsCrossings(crossingCase,
            [{x: 10, y: 30}, {x: 20, y: 24}, {x: 30, y: 30}], 1),
            "tributary bends cannot run through a bridge corridor");
        check(!rivers.TributaryAvoidsCrossings(crossingCase, [{x: 25, y: 20}], 2) &&
            rivers.TributaryAvoidsCrossings(crossingCase, [{x: 27, y: 20}], 2),
            "tributary guards include maximum width and bank apron");
        crossingCase.Crossings[0].axis = "horizontal";
        check(!rivers.TributaryAvoidsCrossings(crossingCase, [{x: 24, y: 20}], 1) &&
            rivers.TributaryAvoidsCrossings(crossingCase, [{x: 20, y: 25}], 1),
            "tributary corridor guard supports horizontal crossings");

        var genericIce = context(913640001, "grammar_ice");
        var circuitRegions = [{point:{x:9,y:22}}, {point:{x:28,y:20}}, {point:{x:57,y:25}}];
        var circuit = MapGen.Layout.RegionIntents.Connect(circuitRegions,
            MapGen.Random.CreateSeeded(2346069788), "circuit");
        var circuitStart = circuitRegions[circuit.spine[0]].point;
        var circuitEnd = circuitRegions[circuit.spine[circuit.spine.length - 1]].point;
        check(circuit.links.length === 3 && Math.abs(circuitStart.x - circuitEnd.x) === 48,
            "a circuit retains its loop while separating arrival and objective");
        var genericBeach = context(913640001, "grammar_beach");
        var failedAuthor = context(13, "grammar_ice");
        failedAuthor.AuthorResult = MapGen.Intent.AuthorResult.Fail(
            MapGen.Intent.AuthorReason.NoValidTransit,
            [MapGen.Intent.AuthorResult.Diagnostic("test.route", "No crossing fits")]);
        failedAuthor.Validation = {ok:false, fatal:false, reasons:["author_failed:NoValidTransit"], warnings:[]};
        var failedAttempt = MapGen.Retry.AttemptSummary(failedAuthor, 0, 0);
        check(failedAttempt.authorFailure &&
            failedAttempt.authorFailure.diagnostics[0].site === "test.route",
            "retry history retains the rejected author's diagnostic");
        check(genericIce.Profile.RegionalComposition === true &&
            genericIce.Profile.RegionalIceTerrain !== undefined,
            "generic ice opts into regional composition");

        // Regional ice raises the default budget before applying the caller's
        // runtime override. Exercise that ordering through the real profile
        // application entry point rather than inspecting a helper constant.
        function appliedIceBudget(overrides) {
            var budgetContext = context(913640001, "grammar_ice", {
                Width: 72, Height: 56, AspectRatioPalette: [],
                RegionalComposition: true, RegionalIceWaterCoverage: 0.30,
                IceLayoutRuntimeOverrides: overrides || null
            });
            budgetContext.GrammarPlan = {intent: {
                iceLayout: {name: "ice_outpost"}
            }};
            MapGen.Grammar.ApplyIceLayoutToRuntimeProfile(budgetContext);
            return budgetContext.Profile;
        }
        var regionalIceBudget = appliedIceBudget(null);
        check(isFinite(regionalIceBudget.MaxWaterCoverage) &&
            regionalIceBudget.MaxWaterCoverage >= 0.30 / 0.78 + 0.02,
            "regional ice applies its water budget before caller overrides");
        var overriddenIceBudget = appliedIceBudget({MaxWaterCoverage: 0.11});
        check(overriddenIceBudget.MaxWaterCoverage === 0.11,
            "ice runtime MaxWaterCoverage override remains authoritative");
        var coverContext = context(913640001, "grammar_ice");
        var density = MapGen.Intent.Variety.RegionalForestDensity(coverContext, 0.68, 0.16);
        var repeatDensity = MapGen.Intent.Variety.RegionalForestDensity(coverContext, 0.68, 0.16);
        var fieldValid = !!density, fieldLow = 1, fieldHigh = 0;
        for(var di = 0; density && di < density.length; ++di) {
            if(density[di] !== repeatDensity[di] || density[di] < 0.05 || density[di] > 0.951)
                fieldValid = false;
            fieldLow = Math.min(fieldLow,density[di]); fieldHigh = Math.max(fieldHigh,density[di]);
        }
        var regionalBeach = context(420240133, "grammar_beach");
        MapGen.Layout.RegionIntents.Prepare(regionalBeach);
        MapGen.Layout.RegionIntents.PlaceAnchors(regionalBeach);
        var regionalAnchors = JSON.stringify(regionalBeach.Anchors);
        MapGen.Layout.Anchors.BuildGrammarBeachCampaign(regionalBeach);
        MapGen.Layout.Anchors.BuildGrammarBeachCampaign(regionalBeach);
        check(JSON.stringify(regionalBeach.Anchors) === regionalAnchors,
            "repeated beach hooks preserve regional endpoints and support");
        check(fieldValid && fieldHigh - fieldLow > 0.20,
            "specialised ice cover field varies spatially and replays exactly");
        check(!coverContext.RegionalPlan && coverContext.IntentStyleContract.regionalCover.regions >= 3,
            "specialised ice cover does not replace its authored gameplay graph");
        check(genericBeach.Profile.RegionalComposition === true,
            "generic beach opts into regional composition");

        // Coast dimensions are shared by the regional anchor planner and the
        // live coast renderer. Keep the contract on finite, monotone depth
        // profiles while allowing the seeded shape vocabulary to evolve.
        var coastForms = {}, coastProfiles = 0, coastShapes = {};
        for(var coastSeed = 0; coastSeed < 16; ++coastSeed) {
            var coastContext = context(420240133 + coastSeed, "grammar_beach");
            var coastDimensions = MapGen.Grammar.RegionalBeachCoastDimensions(coastContext);
            check(coastDimensions && isFinite(coastDimensions.depth) &&
                isFinite(coastDimensions.entry) && coastDimensions.entry >= 0 &&
                coastDimensions.depth >= coastDimensions.entry && coastDimensions.depth < 1,
                "regional beach coast dimensions are finite and ordered");
            coastForms[coastDimensions.form] = true;
            var previousDepth = -Infinity, coastShape = [];
            for(var coastProgress = 0; coastProgress <= 20; ++coastProgress) {
                var depth = MapGen.Grammar.RegionalBeachDepthFraction(
                    coastDimensions, coastProgress / 20);
                check(isFinite(depth) && depth >= previousDepth,
                    "regional beach depth fraction is monotone");
                previousDepth = depth;
                coastShape.push(Math.round(depth * 1000));
            }
            check(Math.abs(MapGen.Grammar.RegionalBeachDepthFraction(coastDimensions, 0) -
                coastDimensions.entry) < 0.000001 &&
                Math.abs(previousDepth - coastDimensions.depth) < 0.000001,
                "regional beach profile reaches its planned entry and final depths");
            coastShapes[coastShape.join(",")] = true;
            ++coastProfiles;
        }
        check(coastProfiles === 16 && Object.keys(coastForms).length >= 2 &&
            Object.keys(coastShapes).length >= 4,
            "regional beach coast sizing varies across seeds");
        var openBeachStyles = 0, denseBeachStyles = 0;
        for(var densitySeed = 0; densitySeed < 32; ++densitySeed) {
            var densityContext = context(9100 + densitySeed, "grammar_beach");
            MapGen.Grammar.ApplyBeachCompositionToRuntimeProfile(densityContext);
            if(densityContext.Profile.TreeCoverage < 0.18) ++openBeachStyles;
            if(densityContext.Profile.TreeCoverage > 0.30) ++denseBeachStyles;
        }
        check(openBeachStyles > 0 && denseBeachStyles > 0,
            "regional beach composition retains both open and dense forest budgets");
        check(genericIce.Profile.ForestShape ===
            context(913640001, "grammar_ice").Profile.ForestShape &&
            genericIce.Profile.RegionalIceTerrain ===
            context(913640001, "grammar_ice").Profile.RegionalIceTerrain,
            "generic ice forest and landscape parameters are deterministic");

        MapGen.Layout.RegionIntents.Prepare(genericIce);
        var icePlan = JSON.stringify(genericIce.RegionalPlan);
        var iceScore = MapGen.Layout.RegionIntents.ForestScore(genericIce, 0, 0, 0.2);
        var iceField = genericIce._regionalForestField;
        check(isFinite(iceScore) && iceField &&
            iceScore === MapGen.Layout.RegionIntents.ForestScore(genericIce, 0, 0, 0.2) &&
            iceField === genericIce._regionalForestField,
            "generic ice regional forest field is cached deterministically");
        var genericIceRepeat = context(913640001, "grammar_ice");
        MapGen.Layout.RegionIntents.Prepare(genericIceRepeat);
        check(icePlan === JSON.stringify(genericIceRepeat.RegionalPlan),
            "generic ice regional plan replays identically");

        var named = ["grammar_ice_maze", "grammar_ice_neck",
            "grammar_ice_skidoo_jump", "grammar_ice_cliff_terrace"];
        for(var namedIndex = 0; namedIndex < named.length; ++namedIndex) {
            var authored = context(37, named[namedIndex]);
            MapGen.Layout.RegionIntents.Prepare(authored);
            check(!authored.RegionalPlan,
                named[namedIndex] + " remains outside generic regional dispatch");
            check(MapGen.Intent.Variety.RegionalForestDensity(authored, 0.68, 0.16) === null,
                named[namedIndex] + " retains its authored forest density");
        }
        var multiplayer = context(37, "grammar_ice", null,
            MapGen.Context.GameModes.Multiplayer());
        MapGen.Layout.RegionIntents.Prepare(multiplayer);
        check(!multiplayer.RegionalPlan,
            "multiplayer ice context remains outside regional dispatch");
        var multiplayerPick = MapGen.Intent.Pipeline.PickConceptForContext(multiplayer);
        check(!multiplayerPick || !multiplayerPick.concept ||
            multiplayerPick.concept.id !== "ice_regional",
            "multiplayer concept dispatch does not select ice regional author");

        var explicitIce = context(37, "grammar_ice", {
            Width: 72, Height: 56, AspectRatioPalette: [],
            RegionalComposition: false, ForestShape: "belts",
            RegionalIceTerrain: "inlets"
        });
        check(explicitIce.Profile.RegionalComposition === false &&
            explicitIce.Profile.ForestShape === "belts" &&
            explicitIce.Profile.RegionalIceTerrain === "inlets",
            "explicit ice caller overrides retain precedence");
        var explicitBeach = context(37, "grammar_beach", {
            Width: 72, Height: 56, AspectRatioPalette: [],
            RegionalComposition: false, ForestShape: "rim"
        });
        check(explicitBeach.Profile.RegionalComposition === false &&
            explicitBeach.Profile.ForestShape === "rim",
            "explicit beach caller overrides retain precedence");

        var sizes = [[56, 44], [72, 56], [96, 72], [128, 96]];
        for(var sizeIndex = 0; sizeIndex < sizes.length; ++sizeIndex) {
            var dimensions = MapGen.Integration.CampaignMapDimensions(
                sizes[sizeIndex][0], sizes[sizeIndex][1], 913640001 + sizeIndex);
            check(dimensions.Width >= 32 && dimensions.Height >= 32 &&
                dimensions.Width <= 160 && dimensions.Height <= 160 &&
                dimensions.ratio <= 2.2 && dimensions.ratio >= 1 / 2.2,
                "beach campaign preset " + sizeIndex + " stays within aspect bounds");
            check(Math.abs(dimensions.area - sizes[sizeIndex][0] * sizes[sizeIndex][1]) /
                (sizes[sizeIndex][0] * sizes[sizeIndex][1]) <= 0.03,
                "beach campaign preset " + sizeIndex + " preserves area");
        }

        var savedEnabled = Settings.RandomMap.Enabled;
        var savedProfileName = Settings.RandomMap.ProfileName;
        var savedMapSizeExplicit = Settings.RandomMap.MapSizeExplicit;
        var savedSeed = Settings.RandomMap.Seed;
        var savedProfile = Settings.RandomMap.Profile;
        var savedWidth = Settings.Width;
        var savedHeight = Settings.Height;
        try {
            Settings.RandomMap.Enabled = true;
            Settings.RandomMap.ProfileName = "grammar_beach";
            Settings.RandomMap.MapSizeExplicit = false;
            Settings.RandomMap.Seed = 913640001;
            Settings.Width = 72;
            Settings.Height = 56;
            var beachOptions = MapGen.Integration.CampaignOptions();
            var beachExpected = MapGen.Integration.CampaignMapDimensions(72, 56, 913640001);
            check(beachOptions.Overrides.Width === beachExpected.Width &&
                beachOptions.Overrides.Height === beachExpected.Height,
                "campaign options apply beach proportions");
        } finally {
            Settings.RandomMap.Enabled = savedEnabled;
            Settings.RandomMap.ProfileName = savedProfileName;
            Settings.RandomMap.MapSizeExplicit = savedMapSizeExplicit;
            Settings.RandomMap.Seed = savedSeed;
            Settings.RandomMap.Profile = savedProfile;
            Settings.Width = savedWidth;
            Settings.Height = savedHeight;
        }

        var branchCount = 0;
        for(var ri = 0; ri < generated.Rivers.length; ++ri) {
            var river = generated.Rivers[ri];
            if(river.kind !== "river_branch") continue;
            ++branchCount;
            var continuous = river.points.length >= 4;
            for(var rp = 1; rp < river.points.length; ++rp)
                if(Math.abs(river.points[rp].x - river.points[rp - 1].x) > 1 ||
                    Math.abs(river.points[rp].y - river.points[rp - 1].y) > 1)
                    continuous = false;
            check(continuous, "generated tributary spine has no unfilled gaps");
        }
        resultFile.writeLine(JSON.stringify({ok: true, checks: checks.length, riverBranches: branchCount,
            generatedProfile: generated.Profile ? generated.Profile.Name : ""}));
    } finally {
        resultFile.close();
    }
})();
