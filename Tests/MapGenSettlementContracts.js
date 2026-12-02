// Native-host settlement planning contracts. Uses the one accepted campaign
// map from the executable and synthetic contexts for the planner API.
(function() {
    var resultFile = new FileIO("mapgen_settlement_contracts.json", false);
    var checks = [];
    function check(ok, message) {
        if(!ok) throw new Error("MapGen settlement contract: " + message);
        checks.push(message);
    }
    function context(seed, mission, style) {
        var profile = MapGen.Profiles.Resolve("grammar_ice", {
            Width: 100, Height: 60, AspectRatioPalette: [],
            RegionalComposition: true, VisualComposition: "open_woods"
        }, MapGen.Random.CreateSeeded(seed));
        var c = MapGen.Context.Create({Seed: seed, Profile: profile,
            GameMode: MapGen.Context.GameModes.Campaign()});
        c.MissionLayout = mission || null;
        if(style) c.Profile.GrammarIceLayoutStyle = style;
        return c;
    }
    function mission(kind, targets, version) {
        return {version: version === undefined ? 2 : version, kind: kind,
            targets: targets || [], minSpacing: 8, minSpanTiles: 12};
    }
    function targets(count) {
        var out = [];
        for(var i = 0; i < count; ++i)
            out.push({x: 18 + i * 25, y: 25 + (i % 2) * 8, radius: 16});
        return out;
    }
    function specs(count) {
        var out = [];
        for(var i = 0; i < count; ++i)
            out.push({building: i % 2 ? "hut" : "barracks", sprite: "soldier"});
        return out;
    }
    function placed(lot, dx, dy) {
        var cx = lot.x + (dx || 0), cy = lot.y + (dy || 0);
        return {settlementLot: lot, rect: {minX:cx-2,minY:cy-2,maxX:cx+2,maxY:cy+2}};
    }
    try {
        OpenFodder.start();
        OpenFodder.createPhases(1, Scenario.Random);
        var generated = Session.MapGenContext;
        check(!!generated && generated.Materialized && generated.LiveValidation &&
            generated.LiveValidation.ok === true,
            "native campaign context is accepted and live-valid");

        var a = context(72731, mission("exploration", targets(5)));
        var b = context(72731, mission("exploration", targets(5)));
        var wanted = specs(7);
        MapGen.Layout.Settlements.Prepare(a, wanted, "open");
        MapGen.Layout.Settlements.Prepare(b, wanted, "open");
        check(JSON.stringify(a.SettlementPlan) === JSON.stringify(b.SettlementPlan),
            "camp and lot plans are deterministic for the same seed and mission");
        check(a.SettlementPlan.camps.length <= 3 &&
            a.SettlementPlan.camps.length <= a.MissionLayout.targets.length,
            "district count is capped by three and existing mission targets");
        check(a.SettlementPlan.lots.length === wanted.length,
            "planner assigns one lot for every required building");
        var lotIds = {}, uniqueLots = true;
        for(var i = 0; i < a.SettlementPlan.lots.length; ++i) {
            var lot = a.SettlementPlan.lots[i];
            if(lotIds[lot.id]) uniqueLots = false;
            lotIds[lot.id] = true;
        }
        check(uniqueLots, "required building lots have unique IDs");

        var compound = context(72732, mission("compound", targets(1)));
        compound.MissionLayout.minSpanTiles = 15;
        MapGen.Layout.Settlements.Prepare(compound, specs(6), "open");
        var compoundInfo = MapGen.Integration.StructureInfo(specs(1)[0], compound);
        var compoundSpacing = compound.MissionLayout.minSpacing;
        var compoundStep = Math.max(Math.ceil(compoundSpacing +
            Math.max(compoundInfo.width,compoundInfo.height) + 2),
            Math.ceil(compound.MissionLayout.minSpanTiles + 2));
        var compoundLots = compound.SettlementPlan.camps[0].lots;
        var minLotX=Infinity,maxLotX=-Infinity,minLotY=Infinity,maxLotY=-Infinity;
        for(var ci=0;ci<compoundLots.length;++ci) {
            minLotX=Math.min(minLotX,compoundLots[ci].x); maxLotX=Math.max(maxLotX,compoundLots[ci].x);
            minLotY=Math.min(minLotY,compoundLots[ci].y); maxLotY=Math.max(maxLotY,compoundLots[ci].y);
        }
        check(compoundLots.length === 6 && maxLotX-minLotX <= 3*compoundStep &&
            maxLotY-minLotY <= 3*compoundStep,
            "six-lot compound stays within three computed steps in both dimensions");

        var lots = a.SettlementPlan.lots;
        var nextAfterFirst = MapGen.Layout.Settlements.Next(a, [
            {candidate: placed(lots[0], 7, -3)}
        ]);
        check(nextAfterFirst && nextAfterFirst.id === lots[1].id &&
            nextAfterFirst.x === lots[1].x && nextAfterFirst.y === lots[1].y,
            "next lot skips occupied lots without translating a different camp");
        var shiftedSameCamp = MapGen.Layout.Settlements.Next(a, [
            {candidate:placed(lots[0],7,-3)},
            {candidate:placed(lots[1])}, {candidate:placed(lots[2])}
        ]);
        check(shiftedSameCamp && shiftedSameCamp.id === lots[3].id &&
            shiftedSameCamp.x === lots[3].x + 7 && shiftedSameCamp.y === lots[3].y - 3,
            "later lots in the first camp follow its first building's actual position");
        var backtracked = MapGen.Layout.Settlements.Next(a, [
            {candidate: placed(lots[0])}, {candidate: placed(lots[2])}
        ]);
        check(backtracked && backtracked.id === lots[1].id,
            "backtracking reuses the first missing lot without colliding with later placements");

        var none = context(12, null);
        MapGen.Layout.Settlements.Prepare(none, wanted, "open");
        var legacy = context(13, mission("exploration", targets(3), 1));
        MapGen.Layout.Settlements.Prepare(legacy, wanted, "open");
        var maze = context(14, mission("exploration", targets(3)), "ice_maze_route");
        MapGen.Layout.Settlements.Prepare(maze, wanted, "maze");
        check(none.SettlementPlan === null && legacy.SettlementPlan === null &&
            maze.SettlementPlan === null,
            "settlements are disabled without a mission, for legacy missions, and for maze policy");

        var spacingContext = context(15, mission("exploration", targets(3)));
        spacingContext.MissionLayout.minSpacing = 18;
        var spacingSpec = {building:"barracks",sprite:"soldier"};
        var ordinarySpacing = MapGen.Integration.StructureSpacing(spacingSpec, spacingContext);
        MapGen.Layout.Settlements.Prepare(spacingContext, wanted, "open");
        var lotSpacing = MapGen.Integration.StructureSpacing(spacingSpec, spacingContext);
        check(ordinarySpacing === lotSpacing,
            "settlement lot scoring does not alter caller hard structure spacing");
        var sameCampSpacing = MapGen.Integration.StructurePairSpacing(spacingContext,
            {spec:spacingSpec,settlementLot:spacingContext.SettlementPlan.lots[0]},
            {spec:spacingSpec,settlementLot:spacingContext.SettlementPlan.lots[3]});
        var crossCampSpacing = MapGen.Integration.StructurePairSpacing(spacingContext,
            {spec:spacingSpec,settlementLot:spacingContext.SettlementPlan.lots[0]},
            {spec:spacingSpec,settlementLot:spacingContext.SettlementPlan.lots[1]});
        var forgedSpacing = MapGen.Integration.StructurePairSpacing(spacingContext,
            {spec:spacingSpec,settlementLot:spacingContext.SettlementPlan.lots[0]},
            {spec:spacingSpec,settlementLot:{id:999,camp:0}});
        check(sameCampSpacing === 18 && crossCampSpacing === 18 &&
            forgedSpacing === 18,
            "same-camp, cross-camp and unknown lots all retain the mission gap");
        spacingContext.LiveStructurePlacements = [
            {rect:{minX:20,minY:20,maxX:24,maxY:24},spec:spacingSpec,
                settlementLot:spacingContext.SettlementPlan.lots[0]},
            {rect:{minX:22,minY:22,maxX:26,maxY:26},spec:spacingSpec,
                settlementLot:spacingContext.SettlementPlan.lots[3]}
        ];
        var overlapReport = {ok:true,reasons:[],counts:{}};
        MapGen.Integration.ValidateLiveStructureSpacing(overlapReport, spacingContext);
        check(!overlapReport.ok,
            "mission spacing rejects overlapping building rectangles");

        var paired = spacingContext.LiveStructurePlacements;
        paired[1].rect = {minX:30,minY:20,maxX:34,maxY:24};
        for(var pi=0;pi<paired.length;++pi) {
            paired[pi].clearingRole = "compound_objective";
            paired[pi].clearingPoint = {x:22,y:22};
            paired[pi].spacingOverride = 2;
        }
        var liveGap = {ok:true,reasons:[],counts:{}}, terrainGap = {ok:true,reasons:[],counts:{}};
        MapGen.Integration.ValidateLiveStructureSpacing(liveGap,spacingContext);
        MapGen.Validate.StructuresSeparated(spacingContext,terrainGap);
        check(!liveGap.ok && !terrainGap.ok,
            "both validators reject a six-tile gap despite shared compound and fallback metadata");
        paired[1].rect = {minX:42,minY:20,maxX:46,maxY:24};
        liveGap = {ok:true,reasons:[],counts:{}};
        terrainGap = {ok:true,reasons:[],counts:{}};
        MapGen.Integration.ValidateLiveStructureSpacing(liveGap,spacingContext);
        MapGen.Validate.StructuresSeparated(spacingContext,terrainGap);
        check(liveGap.ok && terrainGap.ok,
            "both validators accept the exact eighteen-tile footprint gap");

        spacingContext.MissionLayout.campSpacing = 5;
        paired[1].rect = {minX:29,minY:20,maxX:33,maxY:24};
        liveGap = {ok:true,reasons:[],counts:{}};
        terrainGap = {ok:true,reasons:[],counts:{}};
        MapGen.Integration.ValidateLiveStructureSpacing(liveGap,spacingContext);
        MapGen.Validate.StructuresSeparated(spacingContext,terrainGap);
        check(liveGap.ok && terrainGap.ok,
            "both validators accept five tiles between genuine lots in a compact camp");
        paired[1].settlementLot = spacingContext.SettlementPlan.lots[1];
        liveGap = {ok:true,reasons:[],counts:{}};
        terrainGap = {ok:true,reasons:[],counts:{}};
        MapGen.Integration.ValidateLiveStructureSpacing(liveGap,spacingContext);
        MapGen.Validate.StructuresSeparated(spacingContext,terrainGap);
        check(!liveGap.ok && !terrainGap.ok,
            "both validators keep the district gap for lots in separate camps");

        check(generated && generated.MissionLayout && generated.MissionLayout.version === 2 &&
            MapGen.Layout.GameplayPlan.Policy(generated) !== "maze" &&
            generated.Profile && generated.Profile.VisualComposition &&
            generated.SettlementPlan && generated.SettlementPlan.camps.length > 0 &&
            generated.SettlementPlan.lots.length === generated.GameplayPlan.required,
            "accepted active visual mission carries its planned lots for metadata serialization");

        function grid(width, height, value) {
            var rows = [];
            for(var y = 0; y < height; ++y) {
                rows[y] = [];
                for(var x = 0; x < width; ++x) rows[y][x] = value;
            }
            return rows;
        }
        function terrainCase(seed) {
            var c = context(seed, null);
            c.SettlementPlan = {camps:[{id:0,spacing:8,yards:[],lanes:[],shelter:null}],lots:[]};
            c.GameplayPlan = {entries:[]};
            return {context:c, geometry:{water:grid(c.Width,c.Height,0),cliff:grid(c.Width,c.Height,0)}};
        }
        var yardCase = terrainCase(81), yc = yardCase.context;
        var yardSite = {settlementLot:{camp:0},rect:{minX:20,minY:20,maxX:24,maxY:24},
            accessPoint:{x:22,y:25}};
        yc.GameplayPlan.entries = [{candidate:yardSite}];
        yc.Layers.occupied[22][27] = 1;
        MapGen.Layout.SettlementTerrain.Build(yc,yardCase.geometry);
        check(yc.SettlementPlan.camps[0].yards.length === 0 &&
            yc.Layers.path[21][26] === 0 && yc.Layers.path[22][27] === 0,
            "a blocked forecourt rejects the whole yard without partial path writes");

        var protectCase = terrainCase(82), pc = protectCase.context;
        pc.GameplayPlan.entries = [{candidate:yardSite}];
        var camps = pc.SettlementPlan.camps;
        protectCase.geometry.water[13][22] = 1;
        protectCase.geometry.cliff[24][14] = 1;
        MapGen.Layout.Reservations.Rect(pc,{minX:30,minY:24,maxX:30,maxY:24},
            MapGen.Layout.Reservations.FLOOR);
        MapGen.Layout.SettlementTerrain.Build(pc,protectCase.geometry);
        check(pc.Layers.blocked[22][13] === 0 && pc.Layers.blocked[14][24] === 0 &&
            pc.Layers.blocked[30][24] === 0 && protectCase.geometry.water[13][22] === 1 &&
            protectCase.geometry.cliff[24][14] === 1 &&
            (MapGen.Layout.Reservations.At(pc,30,24) & MapGen.Layout.Reservations.FLOOR) !== 0,
            "shelter candidates leave water, cliff and reserved floors untouched");

        var routeCase = terrainCase(83), rc = routeCase.context;
        rc.GameplayPlan.entries = [{candidate:yardSite}];
        rc.Layers.occupied[22][27] = 1;
        routeCase.geometry.water[13][22] = 1;
        routeCase.geometry.cliff[24][14] = 1;
        rc.Layers.path[32][24] = 1;
        rc.Layers.keepClear[32][24] = 1;
        MapGen.Layout.SettlementTerrain.Build(rc,routeCase.geometry);
        check(rc.Layers.blocked[32][24] === 0 &&
            rc.Layers.path[32][24] === 1 && rc.Layers.keepClear[32][24] === 1,
            "shelter candidates preserve protected route and keep-clear cells");

        var restoreCase = terrainCase(85), sc = restoreCase.context;
        MapGen.Layout.SettlementTerrain.Build(sc,restoreCase.geometry);
        var savedShelter = {minX:40,minY:35,maxX:46,maxY:41};
        sc.SettlementPlan.camps[0].shelter = savedShelter;
        // Simulate the jungle cover pass clearing the planned grove.
        for(var sy=savedShelter.minY;sy<=savedShelter.maxY;++sy)
            for(var sx=savedShelter.minX;sx<=savedShelter.maxX;++sx) sc.Layers.blocked[sx][sy]=0;
        var restoredShelters = MapGen.Layout.SettlementTerrain.ApplyShelters(sc);
        check(restoredShelters === 1 && sc.Layers.blocked[43][38] === 1 &&
            sc.Layers.blocked[40][35] === 0 && sc.Layers.blocked[46][41] === 0,
            "cover reapplies a fully safe saved shelter with the authored rounded corners");

        var changedCase = terrainCase(86), cc = changedCase.context;
        MapGen.Layout.SettlementTerrain.Build(cc,changedCase.geometry);
        var changedShelter = {minX:40,minY:35,maxX:46,maxY:41};
        cc.SettlementPlan.camps[0].shelter = changedShelter;
        cc.Layers.water[43][38] = 1;
        check(MapGen.Layout.SettlementTerrain.ApplyShelters(cc) === 0 &&
            cc.Layers.blocked[43][38] === 0 && cc.Layers.blocked[42][38] === 0,
            "a shelter made unsafe by later water changes is rejected atomically");

        var laneCase = terrainCase(84), lc = laneCase.context;
        var camp = lc.SettlementPlan.camps[0];
        var siteA = {settlementLot:{camp:0},rect:{minX:20,minY:20,maxX:24,maxY:24},accessPoint:{x:22,y:24}};
        var siteB = {settlementLot:{camp:0},rect:{minX:20,minY:34,maxX:24,maxY:38},accessPoint:{x:22,y:38}};
        lc.GameplayPlan.entries = [{candidate:siteA},{candidate:siteB}];
        MapGen.Layout.Reservations.Rect(lc,siteA.rect,MapGen.Layout.Reservations.FLOOR);
        MapGen.Layout.Reservations.Rect(lc,siteB.rect,MapGen.Layout.Reservations.FLOOR);
        MapGen.Layout.SettlementTerrain.Build(lc,laneCase.geometry);
        var floorLaneClear = true;
        for(var lp=0;lp<camp.lanes.length;++lp) for(var pi=0;pi<camp.lanes[lp].length;++pi) {
            var point=camp.lanes[lp][pi];
            if(point.x>=20 && point.x<=24 &&
                (point.y>=20 && point.y<=24 || point.y>=34 && point.y<=38)) floorLaneClear=false;
        }
        check(camp.yards.length === 2 && camp.lanes.length > 0 && floorLaneClear,
            "two vertically aligned lots keep both yards and route their lane around both reserved floors");

        resultFile.writeLine(JSON.stringify({ok:true, checks:checks.length,
            generatedProfile:generated.Profile ? generated.Profile.Name : ""}));
    } finally {
        resultFile.close();
    }
})();
