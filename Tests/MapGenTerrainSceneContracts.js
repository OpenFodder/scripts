// Native-host contracts for curved Jungle cliff courses and ground rendering.
// One generated host map is checked; the feature contracts use synthetic data.
(function() {
    var resultFile = new FileIO("mapgen_terrain_scene_contracts.json", false);
    var checks = [];

    function check(ok, message) {
        if(!ok) throw new Error("MapGen terrain scene contract: " + message);
        checks.push(message);
    }

    function context(seed, overrides, mode) {
        var profile = MapGen.Profiles.Resolve("grammar_jungle", overrides || {
            Width: 72, Height: 64, AspectRatioPalette: [], VisualComposition: false
        }, MapGen.Random.CreateSeeded(seed));
        return MapGen.Context.Create({Seed:seed, Profile:profile,
            GameMode:mode || MapGen.Context.GameModes.Campaign()});
    }

    function courseContext(seed) {
        var c = context(seed, {Width:72,Height:64,AspectRatioPalette:[],
            VisualComposition:false,CurvedJungleCliffs:true});
        c.Anchors = {start:{x:5,y:12}, support:{x:33,y:17}, objective:{x:66,y:20}};
        return c;
    }

    function set(layer, x, y, value) {
        MapGen.Layers.Set(layer, x, y, value);
    }

    try {
        OpenFodder.start();
        OpenFodder.createPhases(1, Scenario.Random);
        var generated = Session.MapGenContext;
        check(!!generated && generated.Materialized && generated.LiveValidation &&
            generated.LiveValidation.ok === true,
            "one host-generated map is materialized and live-valid");

        var grammar = MapGen.JungleCliffGrammar;
        check(!!grammar && grammar.strips.length === 6 && grammar.edges.length > 0,
            "original Jungle strip grammar is loaded");
        var seed = 0;
        while(MapGen.Random.HashTile(seed,17,31,20401)%4 !== 3) ++seed;
        var c = courseContext(seed), cliff = {StampHeight:5};
        var path = MapGen.Features.JungleCliffCourse.Plan(c,cliff,32);
        var replay = MapGen.Features.JungleCliffCourse.Plan(courseContext(seed),cliff,32);
        check(path && path.shape === "valley" && path.columns.length === c.Width &&
            JSON.stringify(path) === JSON.stringify(replay),
            "seeded valley course is deterministic and covers the complete width");

        var minY = Infinity, maxY = -Infinity, rose = false, fell = false, legal = {};
        for(var ge = 0; ge < grammar.edges.length; ++ge) {
            var edge = grammar.edges[ge];
            legal[edge.from+":"+edge.to+":"+edge.dy] = true;
        }
        var inBounds = true, anchorsSafe = true, transitionsValid = true;
        for(var px = 0; px < path.columns.length; ++px) {
            var column = path.columns[px];
            minY = Math.min(minY,column.topY); maxY = Math.max(maxY,column.topY);
            if(column.x !== px || column.stripIndex < 0 || column.stripIndex >= grammar.strips.length ||
                column.topY - 1 < 0 || column.topY + cliff.StampHeight + 1 >= c.Height)
                inBounds = false;
            for(var ak in c.Anchors) if(c.Anchors.hasOwnProperty(ak) &&
                !(c.Anchors[ak].y + 4 <= column.topY)) anchorsSafe = false;
            if(px > 0) {
                var previous = path.columns[px-1], dy = column.topY-previous.topY;
                if(dy > 0) rose = true;
                if(dy < 0) fell = true;
                if(!legal[previous.stripIndex+":"+column.stripIndex+":"+dy]) transitionsValid = false;
            }
        }
        check(inBounds && minY < maxY && rose && fell,
            "course body and top caps stay in bounds with both rises and falls");
        check(transitionsValid, "every neighboring strip and elevation change is in the observed grammar");
        check(anchorsSafe, "all mission anchors stay clear on the same side of the course");

        var blocked = courseContext(91991), centerX = Math.floor(blocked.Width/2);
        for(var by = 0; by < blocked.Height; ++by) set(blocked.Layers.water,centerX,by,1);
        var layersBefore = JSON.stringify({water:blocked.Layers.water,owner:blocked.Layers.owner,
            blocked:blocked.Layers.blocked,keepClear:blocked.Layers.keepClear});
        var noPath = MapGen.Features.JungleCliffCourse.Plan(blocked,cliff,32);
        var layersAfter = JSON.stringify({water:blocked.Layers.water,owner:blocked.Layers.owner,
            blocked:blocked.Layers.blocked,keepClear:blocked.Layers.keepClear});
        check(noPath === null && layersBefore === layersAfter && !blocked.Plateau,
            "full-width water obstruction rejects the course without changing terrain layers");

        var legacy = context(91992,{Width:72,Height:64,AspectRatioPalette:[],
            VisualComposition:false,CurvedJungleCliffs:false});
        check(MapGen.Features.JungleCliffCourse.Plan(legacy,cliff,32) === null,
            "legacy Jungle profiles opt out unless curved cliffs are enabled");
        var multiplayer = courseContext(91993);
        multiplayer.GameMode = MapGen.Context.GameModes.Multiplayer();
        check(MapGen.Features.JungleCliffCourse.Plan(multiplayer,cliff,32) === null,
            "multiplayer contexts opt out of curved Jungle courses");
        var bridgeOptOut = context(91994,{Width:72,Height:64,AspectRatioPalette:[],
            VisualComposition:false,CurvedJungleCliffs:true,CliffBridgeTransit:true});
        bridgeOptOut.Anchors = {start:{x:4,y:12},objective:{x:67,y:52}};
        check(MapGen.Features.JungleCliffCourse.Plan(bridgeOptOut,cliff,32) === null,
            "explicit CliffBridgeTransit opts out of a curved Jungle course");

        function routeBarrier(seed, helicopter) {
            var route = context(seed,{Width:72,Height:64,AspectRatioPalette:[],
                VisualComposition:false,CurvedJungleCliffs:true,HelicopterTransit:helicopter});
            route.Anchors = {start:{x:4,y:12},objective:{x:67,y:52}};
            var x = Math.floor(route.Width/2);
            for(var y = 0; y < route.Height; ++y) {
                set(route.Layers.owner,x,y,MapGen.Layers.Owner.ROUTE);
                set(route.Layers.path,x,y,1);
                set(route.Layers.keepClear,x,y,1);
            }
            return route;
        }
        var routeBlocked = routeBarrier(91995,false);
        check(MapGen.Features.JungleCliffCourse.Plan(routeBlocked,cliff,32) === null,
            "route barrier rejects the course when helicopter transit is disabled");
        var routeTransit = routeBarrier(91995,true);
        var routeCourse = MapGen.Features.JungleCliffCourse.Plan(routeTransit,cliff,32);
        var routeSafe = !!routeCourse && routeCourse.columns.length === routeTransit.Width;
        for(var rc = 0; routeSafe && rc < routeCourse.columns.length; ++rc) {
            var routeTop = routeCourse.columns[rc].topY;
            var startClear = routeTransit.Anchors.start.y + 4 <= routeTop;
            var objectiveClear = routeTransit.Anchors.objective.y >=
                routeTop + cliff.StampHeight + 4;
            if(!startClear || !objectiveClear) routeSafe = false;
        }
        check(routeSafe,
            "helicopter transit permits a full-width course across the reserved route while clearing both anchors");

        var channelsA = MapGen.Layout.WaterGeography.Channels(
            MapGen.Random.CreateSeeded(71107),96,72);
        var channelsB = MapGen.Layout.WaterGeography.Channels(
            MapGen.Random.CreateSeeded(71107),96,72);
        check(JSON.stringify(channelsA) === JSON.stringify(channelsB) &&
            channelsA.courses.length === 3,
            "channel geometry replays deterministically with a main course and tributaries");
        var connected = true;
        for(var branch = 1; branch < channelsA.courses.length; ++branch) {
            var end = channelsA.courses[branch][channelsA.courses[branch].length-1],
                joinsMain = false;
            for(var main = 0; main < channelsA.courses[0].length; ++main) {
                var node = channelsA.courses[0][main];
                if(Math.abs(node.x-end.x) < 1e-8 && Math.abs(node.y-end.y) < 1e-8)
                    joinsMain = true;
            }
            if(!joinsMain) connected = false;
        }
        var scoresFinite = true;
        for(var sy = 0; sy <= 8; ++sy) for(var sx = 0; sx <= 8; ++sx)
            if(!isFinite(MapGen.Layout.WaterGeography.Score(channelsA,sx/8,sy/8)))
                scoresFinite = false;
        check(connected && scoresFinite,
            "tributaries join the main channel and produce finite aspect-aware scores");

        var groundOff = context(81100,{Width:12,Height:12,AspectRatioPalette:[],VisualComposition:false});
        var groundOn = context(81100,{Width:12,Height:12,AspectRatioPalette:[],VisualComposition:false});
        groundOn.Profile.NaturalJungleGround = true;
        var cells = [{x:1,y:1,layer:"path"},{x:2,y:1,layer:"terrainEdge"},
            {x:3,y:1,layer:"crossing"},{x:4,y:1,layer:"water"},
            {x:5,y:1,layer:"blocked"}];
        for(var ci = 0; ci < cells.length; ++ci) {
            var cell = cells[ci];
            set(groundOff.Layers[cell.layer],cell.x,cell.y,1);
            set(groundOn.Layers[cell.layer],cell.x,cell.y,1);
        }
        var movementBefore = JSON.stringify({off:{path:groundOff.Layers.path,
            crossing:groundOff.Layers.crossing,water:groundOff.Layers.water,
            blocked:groundOff.Layers.blocked,edge:groundOff.Layers.terrainEdge},
            on:{path:groundOn.Layers.path,crossing:groundOn.Layers.crossing,
            water:groundOn.Layers.water,blocked:groundOn.Layers.blocked,
            edge:groundOn.Layers.terrainEdge}});
        var jungle = MapGen.Terrain.Smoothing.Jungle, chars = jungle.Chars;
        check(jungle.CellChar(groundOff,1,1) === chars.path &&
            jungle.CellChar(groundOn,1,1) === chars.ground &&
            jungle.CellChar(groundOff,2,1) === chars.path &&
            jungle.CellChar(groundOn,2,1) === chars.ground,
            "natural Jungle ground changes path and terrain-edge rendering to ground");
        check(jungle.CellChar(groundOn,3,1) === chars.path &&
            jungle.CellChar(groundOn,4,1) === chars.water &&
            jungle.CellChar(groundOn,5,1) === chars.tree,
            "crossings, water and blocked tree art retain their dedicated chars");
        var movementAfter = JSON.stringify({off:{path:groundOff.Layers.path,
            crossing:groundOff.Layers.crossing,water:groundOff.Layers.water,
            blocked:groundOff.Layers.blocked,edge:groundOff.Layers.terrainEdge},
            on:{path:groundOn.Layers.path,crossing:groundOn.Layers.crossing,
            water:groundOn.Layers.water,blocked:groundOn.Layers.blocked,
            edge:groundOn.Layers.terrainEdge}});
        check(movementBefore === movementAfter,
            "ground rendering leaves gameplay path, crossing and movement layers unchanged");

        function reserveSnapshot(c) {
            return JSON.stringify({owner:c.Layers.owner,keepClear:c.Layers.keepClear,
                occupied:c.Layers.occupied});
        }
        var schematic = context(81101,{Width:24,Height:24,AspectRatioPalette:[],VisualComposition:false});
        schematic.Profile.SceneForests = true;
        schematic.GameplayPlan = {ok:true};
        var beforeSchematic = reserveSnapshot(schematic);
        var structureRecord = {kind:"structure_cluster",point:{x:7,y:7},radius:2,approach:2};
        var objectiveRecord = {kind:"objective_structure",point:{x:17,y:17},radius:2,approach:2};
        MapGen.Features.AddPlacement(schematic,"structures",structureRecord);
        MapGen.Features.AddPlacement(schematic,"structures",objectiveRecord);
        check(schematic.Placements.structures.length === 2 &&
            schematic.Placements.structures[0] === structureRecord &&
            schematic.Placements.structures[1] === objectiveRecord &&
            beforeSchematic === reserveSnapshot(schematic),
            "scene schematic structure records persist without reserving owner, keep-clear or occupied layers");

        var livePlacement = {kind:"live_structure",point:{x:12,y:12},radius:2,approach:2};
        MapGen.Features.AddPlacement(schematic,"structures",livePlacement);
        check(schematic.Layers.occupied[12][12] === "live_structure" &&
            schematic.Layers.keepClear[12][12] === 1 &&
            schematic.Layers.owner[12][12] === MapGen.Layers.Owner.STRUCTURE,
            "actual live structures still reserve their footprint and approach");

        var legacyPlacement = context(81102,{Width:24,Height:24,AspectRatioPalette:[],VisualComposition:false});
        legacyPlacement.Profile.SceneForests = false;
        legacyPlacement.GameplayPlan = {ok:true};
        MapGen.Features.AddPlacement(legacyPlacement,"structures",{
            kind:"structure_cluster",point:{x:12,y:12},radius:2,approach:2
        });
        check(legacyPlacement.Layers.occupied[12][12] === "structure_cluster" &&
            legacyPlacement.Layers.keepClear[12][12] === 1 &&
            legacyPlacement.Layers.owner[12][12] === MapGen.Layers.Owner.STRUCTURE,
            "legacy structure clusters retain their old reservation behavior");

        var protection = context(81103,{Width:24,Height:24,AspectRatioPalette:[],VisualComposition:false});
        protection.Profile.SceneForests = true;
        var outcrop = {x:4,y:5}, live = {x:8,y:5}, ordinary = {x:12,y:5},
            kept = {x:16,y:5}, route = {x:20,y:5};
        set(protection.Layers.outcrop,outcrop.x,outcrop.y,1);
        set(protection.Layers.occupied,outcrop.x,outcrop.y,1);
        set(protection.Layers.outcrop,live.x,live.y,1);
        set(protection.Layers.occupied,live.x,live.y,"live_structure");
        set(protection.Layers.occupied,ordinary.x,ordinary.y,1);
        set(protection.Layers.keepClear,kept.x,kept.y,1);
        set(protection.Layers.path,route.x,route.y,1);
        var jungleProtection = MapGen.Terrain.Smoothing.Jungle, sceneExclusions = true;
        if(jungleProtection.IsOccupiedForTree(protection,outcrop.x,outcrop.y) ||
            jungleProtection.IsProtectedChar(protection,outcrop.x,outcrop.y) ||
            jungleProtection.IsTreeTileProtected(protection,outcrop.x,outcrop.y)) sceneExclusions = false;
        var protectedSpots = [live,ordinary,kept,route];
        for(var pi = 0; pi < protectedSpots.length; ++pi) {
            var spot = protectedSpots[pi];
            var occupiedExpected = spot === live || spot === ordinary;
            if(!!jungleProtection.IsOccupiedForTree(protection,spot.x,spot.y) !== occupiedExpected ||
                !jungleProtection.IsProtectedChar(protection,spot.x,spot.y) ||
                !jungleProtection.IsTreeTileProtected(protection,spot.x,spot.y))
                sceneExclusions = false;
        }
        check(sceneExclusions,
            "scene outcrop reservations allow tree art while live structures, ordinary occupancy, keep-clear and routes stay protected");
        var legacyProtection = context(81104,{Width:24,Height:24,AspectRatioPalette:[],VisualComposition:false});
        legacyProtection.Profile.SceneForests = false;
        set(legacyProtection.Layers.outcrop,8,8,1);
        set(legacyProtection.Layers.occupied,8,8,1);
        check(jungleProtection.IsProtectedChar(legacyProtection,8,8) &&
            jungleProtection.IsTreeTileProtected(legacyProtection,8,8),
            "outcrop occupancy keeps its legacy protected status outside scene forests");

        resultFile.writeLine(JSON.stringify({ok:true,checks:checks.length,generated:true,
            grammarEdges:grammar.edges.length}));
    } finally {
        resultFile.close();
    }
})();
