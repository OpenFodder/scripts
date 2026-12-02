// Native-host contracts for original-mask scene forest placement.
// One real host map is created; all remaining checks use synthetic contexts.
(function() {
    var resultFile = new FileIO("mapgen_scene_forest_contracts.json", false);
    var checks = [];

    function check(ok, message) {
        if(!ok) throw new Error("MapGen scene forest contract: " + message);
        checks.push(message);
    }

    function context(seed, biome, overrides, mode) {
        var profile = MapGen.Profiles.Resolve(biome, overrides || {
            Width: 80, Height: 72, AspectRatioPalette: [],
            VisualComposition: "forest_heartland"
        }, MapGen.Random.CreateSeeded(seed));
        return MapGen.Context.Create({Seed:seed, Profile:profile,
            GameMode:mode || MapGen.Context.GameModes.Campaign()});
    }

    function plan(c, points) {
        c.RegionalPlan = {forestShape:"groves", regions:points.map(function(point) {
            return {point:point};
        })};
        return c.RegionalPlan;
    }

    function count(field) {
        var n = 0;
        for(var i = 0; i < field.length; ++i) if(field[i] > 0) ++n;
        return n;
    }

    try {
        OpenFodder.start();
        OpenFodder.createPhases(1, Scenario.Random);
        var generated = Session.MapGenContext;
        check(!!generated && generated.Materialized && generated.LiveValidation &&
            generated.LiveValidation.ok === true,
            "one host-generated map is materialized and live-valid");

        var points = [{x:40,y:36}];
        function scene(seed, biome, extra) {
            var c = context(seed, biome, extra);
            plan(c, points);
            var field = MapGen.Layout.SceneForests.Field(c);
            return {context:c, field:field};
        }
        var jungleA = scene(87111, "grammar_jungle"), jungleReplay = scene(87111, "grammar_jungle");
        var jungleOther = scene(87112, "grammar_jungle");
        check(jungleA.field && JSON.stringify(Array.prototype.slice.call(jungleA.field)) ===
            JSON.stringify(Array.prototype.slice.call(jungleReplay.field)),
            "Jungle scene forest field replays exactly for the same seed");
        check(jungleA.field === MapGen.Layout.SceneForests.Field(jungleA.context),
            "scene field lookup reuses the cached field instance");
        var changed = 0;
        for(var ji = 0; ji < jungleA.field.length; ++ji)
            if(jungleA.field[ji] !== jungleOther.field[ji]) ++changed;
        check(changed > jungleA.field.length * 0.01,
            "different seeds produce meaningfully different scene masks");

        var jungleLibrary = MapGen.ForestSilhouettes, jungleSources = {};
        for(var jbi = 0; jbi < jungleA.context.RegionalPlan.forestGeometry.bodies.length; ++jbi) {
            var jshape = jungleLibrary[jungleA.context.RegionalPlan.forestGeometry.bodies[jbi].silhouette];
            jungleSources[jshape.source] = true;
        }
        check(jungleSources.jungle && !jungleSources.ice,
            "Jungle scene placement selects only Jungle silhouettes");
        var sizes={};
        for(var bi=0;bi<jungleA.context.RegionalPlan.forestGeometry.bodies.length;++bi)
            sizes[jungleA.context.RegionalPlan.forestGeometry.bodies[bi].sizeClass]=true;
        check(Object.keys(sizes).length>=2,"one map contains more than one forest size class");
        var shaped=[];
        for(var si=0;si<4;++si) {
            var shapeContext=scene(87121,"grammar_jungle").context;
            shapeContext._sceneForestField=null;
            shapeContext.RegionalPlan.forestShape=["branches","bank","clearings","heartwood"][si];
            var shapedField=MapGen.Layout.SceneForests.Field(shapeContext);
            check(!!shapedField && shapeContext.RegionalPlan.forestGeometry.geography.shape===shapeContext.RegionalPlan.forestShape,
                "continuous woodland preserves the "+shapeContext.RegionalPlan.forestShape+" composition");
            var geometry=shapeContext.RegionalPlan.forestGeometry, largest=0;
            for(var cb=0;cb<geometry.bodies.length;++cb) largest=Math.max(largest,geometry.bodies[cb].cells);
            check(geometry.arrangement==="continuous" && largest>geometry.sourceMaskCells*0.5,
                shapeContext.RegionalPlan.forestShape+" retains a dominant connected body instead of separate groves");
            shaped.push(JSON.stringify(Array.prototype.slice.call(shapedField)));
        }
        check(shaped[0]!==shaped[1] && shaped[1]!==shaped[2] && shaped[0]!==shaped[2],
            "same-seed forest styles do not collapse to one scatter pattern");

        var banks=[];
        for(var direction=0;direction<2;++direction) {
            var bank=context(87121,"grammar_jungle"); plan(bank,points);
            bank.RegionalPlan.forestShape="bank";
            bank.Profile.ForestShapeAngle=direction*Math.PI;
            bank.Profile.TreeCoverage=0.32;
            // A broad reserved middle used to spend the coverage budget on
            // both remaining edges, regardless of the chosen bank direction.
            for(var by=3;by<bank.Height-3;++by) for(var bx=25;bx<55;++bx)
                bank.Layers.keepClear[bx][by]=1;
            banks.push(MapGen.Layout.SceneForests.Field(bank));
        }
        var intersection=0, union=0;
        for(var bc=0;bc<banks[0].length;++bc) {
            if(banks[0][bc] || banks[1][bc]) ++union;
            if(banks[0][bc] && banks[1][bc]) ++intersection;
        }
        check(union>0 && intersection/union<0.10,
            "opposing wooded banks stay distinct even with a broad reserved middle");

        var routed=context(87120,"grammar_ice");
        plan(routed,points);
        routed.RegionalPlan.forestShape="bank";
        var route=[];
        for(var px=6;px<74;++px) route.push({x:px,y:18});
        routed._regionalSceneRoutes=[{points:route}];
        var routedField=MapGen.Layout.SceneForests.Field(routed);
        var sceneRooms=routed.RegionalPlan.sceneRooms;
        check(sceneRooms.length>0 && sceneRooms.length<=2,
            "native ice transit plans bounded route clearings before forest allocation");
        var roomUntouched=true;
        for(var sr=0;sr<sceneRooms.length;++sr) {
            var sceneRoom=sceneRooms[sr];
            for(var yy=sceneRoom.y-3;yy<=sceneRoom.y+3;++yy)
                for(var xx=sceneRoom.x-3;xx<=sceneRoom.x+3;++xx)
                    if(routedField[yy*routed.Width+xx]) roomUntouched=false;
        }
        check(roomUntouched,"complete material-patch interiors stay clear in planned route scenes");
        check(routed.RegionalPlan.routeShoulders.length>0 && routed.RegionalPlan.routeShoulders.length<=2,
            "route enclosure is planned between a bounded number of open pauses");
        var boundary=MapGen.Layout.SceneForests.Boundary(routed), safeBorder=true, variedBorder=true;
        for(var side=0;side<4;++side) {
            var min=99,max=0;
            for(var b=0;b<boundary[side].length;++b) {
                var inset=boundary[side][b]; min=Math.min(min,inset); max=Math.max(max,inset);
                safeBorder=safeBorder && inset>=3 && inset<=16 && (!b || Math.abs(inset-boundary[side][b-1])<=1);
            }
            variedBorder=variedBorder && max-min>=1;
        }
        check(safeBorder && variedBorder,"forest boundaries vary on every side without abrupt steps or unsafe canopy margins");
        var bounded=true;
        for(var y=0;y<routed.Height;++y) for(var x=0;x<routed.Width;++x)
            if(routedField[y*routed.Width+x] && (y<boundary[0][x] || y>=routed.Height-boundary[1][x] ||
                x<boundary[2][y] || x>=routed.Width-boundary[3][y])) bounded=false;
        check(bounded,"continuous woods obey the irregular edge instead of a fixed rectangular inset");
        var jungleBoundary=MapGen.Layout.SceneForests.Boundary(jungleA.context), nearEdge=false, jungleSafe=true;
        for(var side=0;side<4;++side) for(var bi=0;bi<jungleBoundary[side].length;++bi) {
            var inset=jungleBoundary[side][bi];
            if(inset===1) nearEdge=true;
            if(inset<1 || inset>14) jungleSafe=false;
        }
        check(nearEdge && jungleSafe,"jungle can meet selected edges while retaining a safe fitting cell");
        check(JSON.stringify(jungleBoundary)===JSON.stringify(MapGen.Layout.SceneForests.Boundary(jungleA.context)),
            "boundary composition replays without consuming mission randomness");
        check(count(routedField)<=Math.ceil(routed.Width*routed.Height*(routed.Profile.TreeCoverage+0.04)),
            "route shoulders redistribute cover within the existing allocation");

        var iceA = scene(87111, "grammar_ice"), iceSources = {};
        for(var ibi = 0; ibi < iceA.context.RegionalPlan.forestGeometry.bodies.length; ++ibi) {
            var ishape = jungleLibrary[iceA.context.RegionalPlan.forestGeometry.bodies[ibi].silhouette];
            iceSources[ishape.source] = true;
        }
        check(iceA.field && iceSources.ice && !iceSources.jungle,
            "Ice scene placement selects only Ice silhouettes");

        var guarded = scene(87113, "grammar_jungle");
        var gl = guarded.context.Layers, gw = guarded.context.Width;
        var keep = {x:15,y:15}, water = {x:25,y:15};
        MapGen.Layers.Set(gl.keepClear, keep.x, keep.y, 1);
        MapGen.Layers.Set(gl.water, water.x, water.y, 1);
        // Rebuild after adding the protected intents.
        guarded.context._sceneForestField = null;
        var protectedField = MapGen.Layout.SceneForests.Field(guarded.context);
        check(protectedField[keep.y * gw + keep.x] === 0 &&
            protectedField[water.y * gw + water.x] === 0,
            "scene mask leaves keep-clear and water cells untouched");

        var room = scene(87114, "grammar_jungle");
        room.context.GameplayPlan = {entries:[{candidate:{rect:{
            minX:34,maxX:46,minY:30,maxY:42
        }}}]};
        room.context._sceneForestField = null;
        var roomField = MapGen.Layout.SceneForests.Field(room.context);
        var rect = room.context.GameplayPlan.entries[0].candidate.rect, roomClear = true;
        for(var ry = rect.minY; ry <= rect.maxY; ++ry)
            for(var rx = rect.minX; rx <= rect.maxX; ++rx)
                if(roomField[ry * room.context.Width + rx] !== 0) roomClear = false;
        check(roomClear, "scene mask keeps the full gameplay structure rectangle clear");

        var iceTerrainContext = scene(87118, "grammar_ice").context;
        var intentMap = MapGen.Intent.Map.Create(iceTerrainContext.Width, iceTerrainContext.Height);
        var intent = MapGen.Intent, iw = intentMap.width;
        intentMap.terrain[15 * iw + 15] = intent.Terrain.WATER;
        intentMap.terrain[18 * iw + 18] = intent.Terrain.CLIFF_BODY;
        intentMap.movement[21 * iw + 21] = intent.Movement.KEEP_CLEAR;
        iceTerrainContext._sceneForestField = null;
        var iceField = MapGen.Layout.SceneForests.Field(iceTerrainContext, intentMap);
        var iceExcluded = !!iceField;
        if(iceField) for(var ii = 0; ii < iceField.length; ++ii) if(iceField[ii] > 0 &&
            (intentMap.terrain[ii] !== intent.Terrain.LAND ||
                intentMap.movement[ii] & intent.Movement.KEEP_CLEAR)) iceExcluded = false;
        check(iceExcluded, "Ice scene field never occupies water, cliff or KEEP_CLEAR intent cells");

        var exact = count(jungleA.field);
        check(exact === jungleA.context.RegionalPlan.forestGeometry.sourceMaskCells,
            "logical mask coverage equals the recorded complete-mask cell count");
        var capped = MapGen.Layout.SceneForests.MinimumCoverage(jungleA.context, 0.9);
        check(capped <= 0.9 && capped <= exact / (jungleA.context.Width*jungleA.context.Height) * 0.75 + 1e-9,
            "scene mask caps requested minimum by its logical source coverage");
        var ordinary = context(87115, "grammar_jungle", {Width:80,Height:72,
            AspectRatioPalette:[],VisualComposition:false});
        check(MapGen.Layout.SceneForests.MinimumCoverage(ordinary, 0.23) === 0.23,
            "minimum-coverage request is unchanged when no scene mask exists");

        var shapeOverride = context(87116, "grammar_jungle", {Width:80,Height:72,
            AspectRatioPalette:[],VisualComposition:"forest_heartland",ForestShape:"groves"});
        var countOverride = context(87117, "grammar_jungle", {Width:80,Height:72,
            AspectRatioPalette:[],VisualComposition:"forest_heartland",ForestBodyCount:3});
        check(!shapeOverride.Profile.SceneForests && !countOverride.Profile.SceneForests,
            "explicit ForestShape or ForestBodyCount disables default scene silhouettes");
        plan(shapeOverride, points); plan(countOverride, points);
        check(MapGen.Layout.SceneForests.Field(shapeOverride) === null &&
            MapGen.Layout.SceneForests.Field(countOverride) === null,
            "explicit forest overrides retain the legacy field path");
        var multiplayer = context(87119, "grammar_jungle", {Width:80,Height:72,
            AspectRatioPalette:[],VisualComposition:"forest_heartland"},
            MapGen.Context.GameModes.Multiplayer());
        plan(multiplayer, points);
        check(MapGen.Layout.SceneForests.Field(multiplayer) === null,
            "multiplayer contexts opt out of scene silhouettes");

        var hierarchy = false;
        for(var ws = 0; ws < 24 && !hierarchy; ++ws) {
            var seed = 99200 + ws, rngA = MapGen.Random.CreateSeeded(seed),
                rngB = MapGen.Random.CreateSeeded(seed);
            var lakesA = MapGen.Layout.WaterGeography.Plan(rngA, 96, 72, true);
            var lakesB = MapGen.Layout.WaterGeography.Plan(rngB, 96, 72, true);
            check(JSON.stringify(lakesA) === JSON.stringify(lakesB),
                "local lake hierarchy replays deterministically");
            if(lakesA.kind === "lakes" && lakesA.patches.length > 1) {
                var minRx = Infinity, maxRx = -Infinity;
                for(var lp = 0; lp < lakesA.patches.length; ++lp) {
                    minRx = Math.min(minRx, lakesA.patches[lp].rx);
                    maxRx = Math.max(maxRx, lakesA.patches[lp].rx);
                }
                hierarchy = maxRx > minRx * 1.15;
            }
        }
        check(hierarchy, "local lake district can contain a deterministic dominant basin and smaller satellites");
        var legacyA = MapGen.Layout.WaterGeography.Plan(MapGen.Random.CreateSeeded(1831), 96, 72);
        var legacyB = MapGen.Layout.WaterGeography.Plan(MapGen.Random.CreateSeeded(1831), 96, 72, false);
        check(JSON.stringify(legacyA) === JSON.stringify(legacyB),
            "omitting local-basin mode preserves the legacy water geography call");

        resultFile.writeLine(JSON.stringify({ok:true,checks:checks.length,generated:true}));
    } finally {
        resultFile.close();
    }
})();
