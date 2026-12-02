// Native-host mission-layout contract.  The executable runner supplies one
// materialized campaign map; synthetic contexts below exercise the mission
// planner and live placement validators without generating extra maps.
(function() {
    var resultFile = new FileIO("mapgen_mission_contracts.json", false);
    var checks = [];
    function check(ok, message) {
        if(!ok) throw new Error("MapGen mission contract: " + message);
        checks.push(message);
    }
    function context(seed, name, overrides, mode) {
        var base = overrides || {Width: 72, Height: 56, AspectRatioPalette: []};
        var profile = MapGen.Profiles.Resolve(name, base,
            MapGen.Random.CreateSeeded(seed));
        return MapGen.Context.Create({Seed: seed, Profile: profile,
            GameMode: mode || MapGen.Context.GameModes.Campaign()});
    }
    function layoutContext(seed, kind, targets) {
        var c = context(seed, "grammar_ice", {
            Width: 100, Height: 60, AspectRatioPalette: [],
            RegionalComposition: true
        });
        c.MissionLayout = {version: 1, kind: kind, targets: targets,
            minSpanTiles: 12, detours: "contract"};
        return c;
    }
    function composedLayoutContext(seed, width, height, overrides) {
        var settings = {Width: width, Height: height, AspectRatioPalette: [],
            RegionalComposition: true, VisualComposition: "open_woods",
            RegionalIceTerrain: "lakes"};
        if(overrides) for(var key in overrides)
            if(overrides.hasOwnProperty(key)) settings[key] = overrides[key];
        return context(seed, "grammar_ice", settings);
    }
    function placement(x, y, region) {
        return {rect: {minX: x, minY: y, maxX: x + 3, maxY: y + 3},
            regionId: region === undefined ? "r" + x : region};
    }
    function liveMapCase(points) {
        var c = context(90127, "grammar_ice", {
            Width: 100, Height: 60, AspectRatioPalette: [],
            RegionalComposition: true, MapScaleStructureFloor: 4,
            MinLiveStructureMapSpanFraction: 0.20
        });
        c.LiveStructurePlacements = [];
        for(var i = 0; i < points.length; ++i)
            c.LiveStructurePlacements.push(placement(points[i][0], points[i][1], "region_" + i));
        var report = {ok: true, reasons: [], counts: {}};
        MapGen.Integration.ValidateLiveStructureMapUse(report, c, 4);
        return report;
    }
    try {
        OpenFodder.start();
        OpenFodder.createPhases(1, Scenario.Random);
        var generated = Session.MapGenContext;
        check(!!generated && generated.Materialized && generated.LiveValidation &&
            generated.LiveValidation.ok === true,
            "current generated campaign map is materialized and live-valid");
        var liveCounts = generated.LiveValidation.counts || {};
        check(generated.MissionLayout && liveCounts.missionLayout &&
            liveCounts.missionLayout.kind === generated.MissionLayout.kind,
            "current generated map validates the selected mission layout");
        check(!!MapGen.Layout && !!MapGen.Layout.MissionLayout,
            "mission layout API is available in the native host");
        var plannedReport = {ok: true, reasons: [], counts: {}};
        MapGen.Layout.ValidatePlannedStructures(generated, plannedReport);
        check(plannedReport.ok && plannedReport.counts.missionLayout &&
            plannedReport.counts.missionLayout.kind === generated.MissionLayout.kind,
            "planned and live validation use the same mission contract");

        var foundVertical = false;
        for(var axisSeed = 0; axisSeed < 16 && !foundVertical; ++axisSeed) {
            var axisContext = context(axisSeed, "grammar_ice", {
                Width: 72, Height: 64, AspectRatioPalette: [], RegionalComposition: true
            });
            axisContext.Profile.GrammarIceLayoutStyle = "ice_neck_route";
            var axisMap = MapGen.Intent.Map.Create(72, 64);
            MapGen.Intent.AuthorForestAxis(function(plan, map, rng, c) {
                var index = 13 * map.width + 9;
                map.terrain[index] = MapGen.Intent.Terrain.FOREST;
                map.claim[index] = MapGen.Intent.Claim.SPAWN_SAFE;
                map._claimPriority[index] = 17;
                map.anchors = {start: {x: 9, y: 13}, objective: {x: 40, y: 25}};
                map.regions.push({kind: "tactical_pocket", at: {x: 17, y: 21}});
                c.IntentStyleContract = {gates: [{x: 9, yStart: 10, yEnd: 30, thickness: 4}]};
                return MapGen.Intent.AuthorResult.Ok([]);
            }, {}, axisMap, {}, axisContext);
            if(axisContext.IntentStyleContract.routeAxis !== "vertical") continue;
            foundVertical = true;
            var destination = 9 * axisMap.width + 13;
            check(axisMap.terrain[destination] === MapGen.Intent.Terrain.FOREST &&
                axisMap.claim[destination] === MapGen.Intent.Claim.SPAWN_SAFE &&
                axisMap._claimPriority[destination] === 17,
                "vertical forest intent preserves rectangular terrain, claims and priorities");
            check(axisMap.anchors.start.x === 13 && axisMap.anchors.start.y === 9 &&
                axisMap.regions[0].at.x === 21 && axisMap.regions[0].at.y === 17 &&
                axisContext.IntentStyleContract.gates[0].transposed,
                "vertical forest anchors, pockets and gate validation share the final orientation");
        }
        check(foundVertical, "generic ice can select a vertical forest route");

        var repeatA = context(44117, "grammar_ice");
        var repeatB = context(44117, "grammar_ice");
        var anchors = {start: {x: 62, y: 30}, objective: {x: 18, y: 30}};
        var planA = MapGen.Layout.MissionLayout.Prepare(repeatA, anchors);
        var planB = MapGen.Layout.MissionLayout.Prepare(repeatB, anchors);
        check(JSON.stringify(planA) === JSON.stringify(planB),
            "mission planning is deterministic for seed, profile and anchors");
        check(planA && planA.targets && planA.targets.length > 0,
            "campaign mission planning creates at least one target");

        var visualKinds = {compound:0, linked_camps:0, exploration:0}, visualSamples = 60;
        for(var visualSeed = 0; visualSeed < visualSamples; ++visualSeed) {
            var visualContext = composedLayoutContext(visualSeed, 72, 56);
            ++visualKinds[MapGen.Layout.MissionLayout.Kind(visualContext)];
        }
        check(visualKinds.compound > 0 && visualKinds.compound <= visualSamples / 3 &&
            visualKinds.linked_camps > 0 && visualKinds.exploration > visualKinds.compound,
            "visual compositions make compounds occasional while linked camps and exploration remain common");
        var cliffMission = composedLayoutContext(83, 72, 56, {RegionalIceCliff:true});
        check(MapGen.Layout.MissionLayout.Kind(cliffMission) === "crossing",
            "regional ice cliff composition forces a crossing mission");

        var smallMission = composedLayoutContext(291, 48, 40), largeMission = composedLayoutContext(291, 120, 100);
        var smallMissionPlan = MapGen.Layout.MissionLayout.Prepare(smallMission, {
            start:{x:4,y:4}, objective:{x:44,y:36}});
        var largeMissionPlan = MapGen.Layout.MissionLayout.Prepare(largeMission, {
            start:{x:4,y:4}, objective:{x:116,y:96}});
        check(smallMissionPlan && largeMissionPlan &&
            largeMissionPlan.minSpacing > smallMissionPlan.minSpacing &&
            largeMissionPlan.minSpanTiles > smallMissionPlan.minSpanTiles,
            "visual mission spacing and span targets grow with the short map side");
        check(smallMissionPlan.minSpacing >= 12 && largeMissionPlan.minSpacing === 20,
            "small visual maps retain twelve tiles of clearance and large maps reach twenty");
        var compoundGapChecked = false;
        for(var gapSeed=0;gapSeed<60 && !compoundGapChecked;++gapSeed) {
            var candidateMission = composedLayoutContext(gapSeed,72,56);
            if(MapGen.Layout.MissionLayout.Kind(candidateMission) !== "compound") continue;
            var compoundGap = MapGen.Layout.MissionLayout.Prepare(candidateMission,anchors);
            compoundGapChecked = compoundGap.minSpacing >= 12;
        }
        check(compoundGapChecked,"visual compound missions receive no smaller building gap");
        var spacingScorePlan = {kind:"exploration", targets:[{x:50,y:30,radius:30}], preferredSpacing:12};
        var nearScore = MapGen.Layout.MissionLayout.Score(spacingScorePlan,
            {x:52,y:30}, 0, [0], [{x:53,y:30}]);
        var farScore = MapGen.Layout.MissionLayout.Score(spacingScorePlan,
            {x:48,y:30}, 0, [0], [{x:53,y:30}]);
        check(farScore > nearScore,
            "preferred spacing favors the farther candidate within the same target");

        var legacyKinds = ["compound", "linked_camps", "exploration"], legacyStable = true;
        for(var legacySeed = 0; legacySeed < 24; ++legacySeed) {
            var legacyMission = context(legacySeed, "grammar_ice", {
                Width:72, Height:56, AspectRatioPalette:[], RegionalComposition:true,
                VisualComposition:false, RegionalIceTerrain:"lakes"
            });
            var legacyHash = MapGen.Random.HashTile(legacySeed, 83, 41, 19601);
            if(MapGen.Layout.MissionLayout.Kind(legacyMission) !== legacyKinds[legacyHash % 3] ||
                legacyMission.Profile.VisualComposition !== false) legacyStable = false;
        }
        check(legacyStable,
            "VisualComposition false retains the legacy mission choices and caller setting");
        var callerPlan = {version:1,kind:"compound",targets:[{x:1,y:1}]};
        smallMission.MissionLayout = callerPlan;
        check(MapGen.Layout.MissionLayout.Prepare(smallMission, null) === callerPlan,
            "an explicit caller mission plan remains authoritative");

        var named = ["grammar_ice_maze", "grammar_ice_neck",
            "grammar_ice_skidoo_jump", "grammar_ice_cliff_terrace"];
        for(var ni = 0; ni < named.length; ++ni) {
            var authored = context(44117, named[ni]);
            check(MapGen.Layout.MissionLayout.Kind(authored) === null,
                named[ni] + " has no generic mission layout");
        }
        var multiplayer = context(44117, "grammar_ice", null,
            MapGen.Context.GameModes.Multiplayer());
        check(MapGen.Layout.MissionLayout.Kind(multiplayer) === null,
            "multiplayer context has no campaign mission layout");

        var compoundTargets = [{x: 50, y: 30, radius: 18}];
        var compoundGood = layoutContext(11, "compound", compoundTargets);
        var goodReport = {ok: true, reasons: [], counts: {}};
        MapGen.Layout.MissionLayout.Validate(compoundGood,
            [{x: 50, y: 30}, {x: 53, y: 31}, {x: 4, y: 4}, {x: 8, y: 5}], goodReport);
        check(goodReport.ok === true,
            "compound permits clustered footprints when at least half reach objective radius");
        var compoundBad = layoutContext(11, "compound", compoundTargets);
        var badReport = {ok: true, reasons: [], counts: {}};
        MapGen.Layout.MissionLayout.Validate(compoundBad,
            [{x: 4, y: 4}, {x: 8, y: 5}, {x: 12, y: 4}, {x: 16, y: 5}], badReport);
        check(badReport.ok === false && badReport.reasons.length > 0,
            "compound rejects a cluster outside the objective radius");

        var camps = layoutContext(12, "linked_camps",
            [{x: 15, y: 15, radius: 20}, {x: 85, y: 45, radius: 20}]);
        var campsBad = {ok: true, reasons: [], counts: {}};
        MapGen.Layout.MissionLayout.Validate(camps,
            [{x: 15, y: 15}, {x: 17, y: 16}, {x: 19, y: 17}], campsBad);
        check(campsBad.ok === false && campsBad.reasons.length > 0,
            "multi-target camps rejects all buildings in one target");
        var campsGood = {ok: true, reasons: [], counts: {}};
        MapGen.Layout.MissionLayout.Validate(camps,
            [{x: 15, y: 15}, {x: 85, y: 45}], campsGood);
        check(campsGood.ok === true,
            "multi-target camps accepts buildings distributed across targets");

        var exploration = layoutContext(13, "exploration", [
            {x: 15, y: 15, radius: 12}, {x: 50, y: 30, radius: 12},
            {x: 85, y: 45, radius: 12}]);
        var explorationBad = {ok: true, reasons: [], counts: {}};
        MapGen.Layout.MissionLayout.Validate(exploration,
            [{x: 15, y: 15}, {x: 50, y: 30}, {x: 52, y: 30}], explorationBad);
        check(explorationBad.ok === false,
            "exploration checks all required targets");
        var explorationGood = {ok: true, reasons: [], counts: {}};
        MapGen.Layout.MissionLayout.Validate(exploration,
            [{x: 15, y: 15}, {x: 50, y: 30}, {x: 85, y: 45}], explorationGood);
        check(explorationGood.ok === true,
            "exploration accepts one structure in each required target");

        compoundGood.Profile.MapScaleStructureFloor = 4;
        compoundGood.LiveStructurePlacements = [placement(38, 22), placement(50, 22),
            placement(38, 34), placement(50, 34)];
        var liveCompound = {ok: true, reasons: [], counts: {}};
        MapGen.Integration.ValidateLiveStructureMapUse(liveCompound, compoundGood, 4);
        check(liveCompound.ok && liveCompound.counts.missionLayout.targetCounts[0] === 4,
            "live validator accepts a compound without fixed map-sector coverage");
        compoundGood.LiveStructurePlacements = [placement(2, 2), placement(14, 2),
            placement(2, 14), placement(14, 14)];
        liveCompound = {ok: true, reasons: [], counts: {}};
        MapGen.Integration.ValidateLiveStructureMapUse(liveCompound, compoundGood, 4);
        check(!liveCompound.ok && liveCompound.counts.missionLayout.targetCounts[0] === 0,
            "live validator rejects moving a compound away from its intended objective");

        compoundGood.LiveStructurePlacements = [placement(38, 22)];
        liveCompound = {ok: true, reasons: [], counts: {}};
        MapGen.Integration.ValidateLiveStructureMapUse(liveCompound, compoundGood, 4);
        check(!liveCompound.ok, "mission layout does not bypass the required structure count");
        compoundGood.LiveStructurePlacements = [placement(38, 22), placement(40, 22)];
        var spacingReport = {ok: true, reasons: [], counts: {}};
        MapGen.Integration.ValidateLiveStructureSpacing(spacingReport, compoundGood);
        check(!spacingReport.ok, "compound spacing still rejects overlapping buildings");

        check(liveMapCase([[8, 8], [80, 8], [8, 45], [80, 45]]).ok === true,
            "live map-use accepts structures spanning the map");
        check(liveMapCase([[40, 28], [42, 29], [44, 30], [46, 31]]).ok === false,
            "live map-use rejects structures clustered in one small area");

        resultFile.writeLine(JSON.stringify({ok: true, checks: checks.length,
            generatedProfile: generated.Profile ? generated.Profile.Name : ""}));
    } finally {
        resultFile.close();
    }
})();
