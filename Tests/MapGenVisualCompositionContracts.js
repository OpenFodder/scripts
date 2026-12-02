// Native-host contracts for visual composition selection and forest geometry.
// One real accepted map is created by the host; the remaining checks exercise
// deterministic profile/context and layer APIs without generating extra maps.
(function() {
    var resultFile = new FileIO("mapgen_visual_composition_contracts.json", false);
    var checks = [];

    function check(ok, message) {
        if(!ok) throw new Error("MapGen visual composition contract: " + message);
        checks.push(message);
    }

    function resolve(seed, name, overrides, mode) {
        return MapGen.Profiles.Resolve(name, overrides || {
            Width: 72, Height: 56, AspectRatioPalette: []
        }, MapGen.Random.CreateSeeded(seed), mode);
    }

    function context(seed, name, overrides, mode) {
        var profile = resolve(seed, name, overrides, mode);
        return MapGen.Context.Create({Seed: seed, Profile: profile,
            GameMode: mode || MapGen.Context.GameModes.Campaign()});
    }

    function geometryContext(seed, shape, regions) {
        var c = context(seed, "grammar_jungle", {
            Width: 72, Height: 56, AspectRatioPalette: [],
            ForestShape: shape, ForestShapeAngle: 0.37,
            ForestShapePhase: 0.19, ForestShapeBands: 2,
            ForestBodyCount: 4
        });
        c.RegionalPlan = {forestShape: shape, regions: regions || []};
        return c;
    }

    try {
        OpenFodder.start();
        OpenFodder.createPhases(1, Scenario.Random);

        var generated = Session.MapGenContext;
        check(!!generated && generated.Materialized && generated.LiveValidation &&
            generated.LiveValidation.ok === true,
            "one real generated map is materialized and live-valid");

        var seed = 913640001;
        var first = resolve(seed, "grammar_jungle");
        var repeat = resolve(seed, "grammar_jungle");
        check(JSON.stringify(first) === JSON.stringify(repeat),
            "composition resolution is deterministic for a seed");
        var styles=["forest_clearings","open_woods","forest_bank","broken_woods","branching_woods","forest_heartland"];
        var waterSeeds={}, landscapes={}, waterShapes={};
        for(var st=0;st<styles.length;++st) {
            var waterProfile=resolve(seed,"grammar_jungle",{VisualComposition:styles[st]});
            waterSeeds[waterProfile.WaterSeed]=true;
            landscapes[waterProfile.CompositionVariant]=true;
            waterShapes[waterProfile.WaterBodyKind]=true;
        }
        check(Object.keys(waterSeeds).length===6 && Object.keys(landscapes).length>=3 && Object.keys(waterShapes).length>=3,
            "same-seed styles vary water streams, landscape families and basin geometry");
        var authoredWater=resolve(seed,"grammar_ice",{RegionalIceTerrain:"river_loop"});
        check(authoredWater.RegionalIceTerrain==="river_loop" && authoredWater.WaterBodyKind===undefined,
            "an explicit ice water mode remains authoritative");
        var oldWater=resolve(seed,"grammar_jungle",{VisualComposition:false});
        check(oldWater.WaterSeed===undefined && oldWater.WaterBodyKind===undefined,
            "legacy opt-out retains the original water stream and geometry");
        var waterKinds=["lakes","long_basin","lake_chain","crescent","inlets","meander","tributaries"];
        for(var wk=0;wk<waterKinds.length;++wk) {
            var waterPlan=MapGen.Layout.WaterGeography.Plan(MapGen.Random.CreateSeeded(seed),80,72,true,waterKinds[wk]);
            var wet=0,dry=0,finite=true;
            for(var wy=0;wy<20;++wy) for(var wx=0;wx<20;++wx) {
                var score=MapGen.Layout.WaterGeography.Score(waterPlan,wx/20,wy/20);
                finite=finite && isFinite(score);
                if(score>0) ++wet; else ++dry;
            }
            check(finite && wet>0 && dry>0,"the "+waterKinds[wk]+" water plan has finite, distinct wet and dry regions");
            if(waterKinds[wk]==="meander") {
                var minRadius=Infinity,maxRadius=0;
                for(var segment=0;segment<waterPlan.segments.length;++segment) {
                    var radius=waterPlan.segments[segment].radius2;
                    minRadius=Math.min(minRadius,radius); maxRadius=Math.max(maxRadius,radius);
                }
                check(waterPlan.courses.length===1 && maxRadius>minRadius*1.5,
                    "a meandering river has one course with substantial pools and narrows");
            }
        }
        var shores={};
        for(var st=0;st<styles.length;++st) {
            var beachContext=context(seed,"grammar_beach",{VisualComposition:styles[st]});
            var coast=MapGen.Grammar.RegionalBeachCoastDimensions(beachContext), previous=-1, monotone=true, samples=[];
            for(var step=0;step<=100;++step) {
                var depth=MapGen.Grammar.RegionalBeachDepthFraction(coast,step/100);
                monotone=monotone && depth>=previous && depth>=0 && depth<1;
                previous=depth; samples.push(depth);
            }
            shores[JSON.stringify(samples)]=true;
            check(monotone,styles[st]+" retains the beach atlas's one-sided coast");
        }
        check(Object.keys(shores).length===6,"changing style also changes the beach coastline");
        var inlet=MapGen.Layout.WaterGeography.Plan(MapGen.Random.CreateSeeded(seed),80,72,true,"inlets");
        inlet.edge=0;
        inlet.shoreSites=[{along:0.5,inward:0.20,margin:0.14,length:80}];
        var connected=true;
        for(var step=20;step<=100;++step)
            if(MapGen.Layout.WaterGeography.Score(inlet,0.5,step/100)>0) connected=false;
        check(connected,"inlet setbacks leave protected objective ground connected to inland terrain");
        var explicitWater=resolve(seed,"grammar_ice",{VisualComposition:"open_woods",WaterSeed:91,WaterBodyKind:"lakes"});
        explicitWater.WaterSeed=0; explicitWater.WaterBodyKind="inlets";
        MapGen.VisualCompositions.ApplyRuntime({Profile:explicitWater});
        check(explicitWater.WaterSeed===91 && explicitWater.WaterBodyKind==="lakes",
            "explicit water geometry and seed survive runtime composition tuning");
        check(typeof first.VisualComposition === "string" &&
            first.VisualComposition.length > 0,
            "generic jungle receives a visual composition");

        var biomes = ["grammar_jungle", "grammar_beach", "grammar_ice"];
        var newCompositions = ["branching_woods", "forest_heartland"];
        for(var bmi = 0; bmi < biomes.length; ++bmi)
            for(var nci = 0; nci < newCompositions.length; ++nci) {
                var visual = newCompositions[nci];
                var composed = resolve(seed, biomes[bmi], {
                    Width:72, Height:56, AspectRatioPalette:[], VisualComposition:visual
                });
                var expectedShape = visual === "branching_woods" ? "branches" : "heartwood";
                check(composed.VisualComposition === visual && composed.ForestShape === expectedShape,
                    visual + " resolves for " + biomes[bmi]);
                composed.ForestShape = "groves"; composed.TreeCoverage = 0.8;
                MapGen.VisualCompositions.ApplyRuntime({Profile:composed});
                check(composed.ForestShape === expectedShape && composed.TreeCoverage < 0.8,
                    visual + " survives runtime tuning for " + biomes[bmi]);
                var explicitShape = resolve(seed, biomes[bmi], {
                    Width:72, Height:56, AspectRatioPalette:[], VisualComposition:visual,
                    ForestShape:"belts", TreeCoverage:0.37
                });
                explicitShape.ForestShape = "groves"; explicitShape.TreeCoverage = 0.8;
                MapGen.VisualCompositions.ApplyRuntime({Profile:explicitShape});
                check(explicitShape.ForestShape === "belts" && explicitShape.TreeCoverage === 0.37,
                    visual + " preserves explicit caller forest settings for " + biomes[bmi]);
            }

        var caller = resolve(seed, "grammar_jungle", {
            Width: 72, Height: 56, AspectRatioPalette: [],
            TreeCoverage: 0.37, ForestShape: "belts"
        });
        check(caller.TreeCoverage === 0.37 && caller.ForestShape === "belts",
            "explicit caller TreeCoverage and ForestShape remain authoritative");
        caller.TreeCoverage = 0.8; caller.ForestShape = "groves";
        MapGen.VisualCompositions.ApplyRuntime({Profile:caller});
        check(caller.TreeCoverage === 0.37 && caller.ForestShape === "belts",
            "late composition tuning restores explicit caller values");
        var ranged = resolve(seed,"grammar_jungle",{TreeCoverage:[0.31,0.39]});
        var selectedCoverage = ranged.TreeCoverage;
        ranged.TreeCoverage = 0.8;
        MapGen.VisualCompositions.ApplyRuntime({Profile:ranged});
        check(ranged.TreeCoverage === selectedCoverage && selectedCoverage >= 0.31 && selectedCoverage <= 0.39,
            "late tuning reuses a resolved caller range without another random draw");

        var iceCaller = resolve(seed, "grammar_ice", {
            Width: 72, Height: 56, AspectRatioPalette: [],
            VisualComposition: "forest_clearings",
            ForcedIceLayoutStyle: "ice_tree_maze"
        });
        check(iceCaller.VisualComposition === "forest_clearings" &&
            iceCaller.ForcedIceLayoutStyle === "ice_tree_maze",
            "explicit ice composition and forced style remain authoritative");
        var authoredIce = resolve(seed,"grammar_ice",{ForcedIceLayoutStyle:"ice_neck_route"});
        check(!authoredIce.VisualComposition && authoredIce.ForcedIceLayoutStyle === "ice_neck_route",
            "a caller-selected authored ice style opts out of automatic compositions");
        var sparseIce = context(seed,"grammar_ice",{Width:72,Height:56,AspectRatioPalette:[],
            VisualComposition:"forest_bank"});
        sparseIce.GrammarPlan = {intent:{iceLayout:{name:"ice_outpost"}}};
        MapGen.Grammar.ApplyIceLayoutToRuntimeProfile(sparseIce);
        MapGen.VisualCompositions.ApplyRuntime(sparseIce);
        var floor = Math.round(sparseIce.Profile.MinRenderedTreeTileCoverage * 72 * 56);
        sparseIce.RenderedMap = {Smoothing:{treeTiles:floor}};
        var floorReport = MapGen.Validate.CreateReport();
        MapGen.Validate.RenderedTreeTargets(sparseIce,floorReport);
        check(floorReport.ok && floor < 0.085 * 72 * 56,
            "regional ice floor replaces the cached outpost minimum after late tuning");
        sparseIce.RenderedMap.Smoothing.treeTiles = floor - 1;
        floorReport = MapGen.Validate.CreateReport();
        MapGen.Validate.RenderedTreeTargets(sparseIce,floorReport);
        check(!floorReport.ok,"regional forest coverage still has a rendered minimum");

        var legacy = resolve(seed, "grammar_jungle", {
            Width: 72, Height: 56, AspectRatioPalette: [],
            VisualComposition: false, ForestShape: "belts",
            TreeCoverage: 0.37
        });
        check(legacy.VisualComposition === false &&
            legacy.ForestShape === "belts" && legacy.TreeCoverage === 0.37,
            "VisualComposition false preserves explicit older profile behavior");

        // Exercise the public ProfileName + Overrides path directly. Resolving
        // first would miss the game-mode argument at Context.Create.
        var multiplayer = MapGen.Context.Create({Seed: seed,
            ProfileName: "grammar_jungle",
            Overrides: {Width: 72, Height: 56, AspectRatioPalette: []},
            GameMode: MapGen.Context.GameModes.Multiplayer()});
        check(multiplayer.Profile.VisualComposition === undefined &&
            multiplayer.Profile.VisualCompositionSettings === undefined,
            "multiplayer ProfileName context receives no visual composition");

        var regions = [
            {x: 2, y: 2, w: 30, h: 25, point: {x: 15, y: 14}},
            {x: 34, y: 2, w: 32, h: 25, point: {x: 50, y: 14}},
            {x: 2, y: 30, w: 64, h: 23, point: {x: 34, y: 41}}
        ];
        var clearA = geometryContext(4411, "clearings", regions);
        var clearB = geometryContext(4411, "clearings", regions);
        var clearPlanA = MapGen.Layout.ForestGeography.Plan(clearA);
        var clearPlanB = MapGen.Layout.ForestGeography.Plan(clearB);
        check(JSON.stringify(clearPlanA) === JSON.stringify(clearPlanB),
            "forest clearing geometry replays exactly");
        check(clearPlanA.bodies.length === regions.length,
            "forest clearings produce one body per regional site");

        var bankA = geometryContext(4411, "bank");
        var bankB = geometryContext(4412, "bank");
        var bankFieldA = MapGen.Layout.ForestGeography.Field(bankA);
        var bankFieldB = MapGen.Layout.ForestGeography.Field(bankB);
        var bankMin = 1, bankMax = 0, bankDifferent = false;
        for(var bi = 0; bi < bankFieldA.length; ++bi) {
            bankMin = Math.min(bankMin, bankFieldA[bi]);
            bankMax = Math.max(bankMax, bankFieldA[bi]);
            if(bankFieldA[bi] !== bankFieldB[bi]) bankDifferent = true;
        }
        check(bankMax - bankMin > 0.5,
            "bank forest field has meaningful spatial variation");
        check(bankDifferent, "different bank seeds produce different fields");

        var forestSizes = [[24,20],[40,72],[72,40]];
        var forestFieldsValid = true, forestSeedChanges = true, forestShapeDistinct = true;
        for(var fsi = 0; fsi < forestSizes.length; ++fsi) {
            var fw = forestSizes[fsi][0], fh = forestSizes[fsi][1];
            for(var fshape = 0; fshape < 2; ++fshape) {
                var shape = fshape === 0 ? "branches" : "heartwood";
                function makeForestField(fseed, fshapeName) {
                    var fc = context(fseed, "grammar_jungle", {
                        Width:fw, Height:fh, AspectRatioPalette:[],
                        VisualComposition:fshapeName === "heartwood" ? "forest_heartland" :
                            fshapeName === "branches" ? "branching_woods" : "broken_woods",
                        ForestShape:fshapeName, ForestShapeAngle:0.63,
                        ForestShapePhase:0.29, ForestShapeBands:2
                    });
                    fc.RegionalPlan = {forestShape:fshapeName, regions:[]};
                    return MapGen.Layout.ForestGeography.Field(fc);
                }
                var fieldA = makeForestField(7201, shape), fieldReplay = makeForestField(7201, shape);
                var fieldOther = makeForestField(7202, shape), groves = makeForestField(7201, "groves");
                var changed = 0, shapeDifference = 0, cutoff = Math.floor(fieldA.length * 0.30);
                var sortedA = Array.prototype.slice.call(fieldA).sort(function(a,b){return b-a;});
                var sortedG = Array.prototype.slice.call(groves).sort(function(a,b){return b-a;});
                var thresholdA = sortedA[cutoff], thresholdG = sortedG[cutoff];
                for(var fcix = 0; fcix < fieldA.length; ++fcix) {
                    var av = fieldA[fcix], gv = groves[fcix];
                    if(!isFinite(av) || av < -0.00001 || av > 1.00001) forestFieldsValid = false;
                    if(av !== fieldOther[fcix]) ++changed;
                    if((av >= thresholdA) !== (gv >= thresholdG)) ++shapeDifference;
                }
                if(changed < fieldA.length * 0.02) forestSeedChanges = false;
                if(shapeDifference < fieldA.length * 0.08) forestShapeDistinct = false;
                if(JSON.stringify(Array.prototype.slice.call(fieldA)) !==
                    JSON.stringify(Array.prototype.slice.call(fieldReplay))) forestFieldsValid = false;
            }
        }
        check(forestFieldsValid,
            "branching and heartwood fields replay as finite normalized fields at small, tall and wide sizes");
        check(forestSeedChanges,
            "branching and heartwood fields change meaningfully with the seed");
        check(forestShapeDistinct,
            "branching and heartwood top thirty percent masks differ from rounded groves");

        var treeCase = context(77, "grammar_jungle", {
            Width: 8, Height: 8, AspectRatioPalette: [],
            VisualComposition: false
        });
        var layers = treeCase.Layers;
        MapGen.Layers.Set(layers.blocked, 2, 2, 1);
        MapGen.Layers.Set(layers.owner, 2, 2, MapGen.Layers.Owner.OPEN);
        check(MapGen.Metrics.IsTreeBlocked(treeCase, 2, 2),
            "blocked open-owner cell counts as tree cover");
        MapGen.Layers.Set(layers.water, 2, 2, 1);
        check(!MapGen.Metrics.IsTreeBlocked(treeCase, 2, 2),
            "blocked water cell is excluded from tree cover");

        function surfaceCase(seed, coverage) {
            var c = context(seed, "grammar_jungle", {
                Width: 32, Height: 24, AspectRatioPalette: [],
                VisualComposition: false, SurfaceDetailCoverage: coverage
            });
            var tiles = MapGen.Layers.Create(c.Width, c.Height, 123);
            for(var sx = 0; sx < c.Width; ++sx)
                for(var sy = 0; sy < c.Height; ++sy)
                    MapGen.Layers.Set(c.Layers.owner, sx, sy, MapGen.Layers.Owner.OPEN);
            return {context:c, tiles:tiles};
        }

        var surfaceA = surfaceCase(81231, 0.18), surfaceB = surfaceCase(81231, 0.18);
        var noneOwner = surfaceCase(81233, 0.18);
        // OPEN is the claimed-land owner; NONE is the default unclaimed ground
        // and must remain eligible for the surface pass as well.
        check(MapGen.Terrain.SurfaceDetail.Eligible(noneOwner.context,
            noneOwner.tiles, 1, 1),
            "unclaimed NONE-owner ground remains surface-detail eligible");
        var surfaceReportA = MapGen.Terrain.SurfaceDetail.Apply(surfaceA.context, surfaceA.tiles);
        var surfaceReportB = MapGen.Terrain.SurfaceDetail.Apply(surfaceB.context, surfaceB.tiles);
        check(JSON.stringify(surfaceA.tiles) === JSON.stringify(surfaceB.tiles) &&
            JSON.stringify(surfaceReportA) === JSON.stringify(surfaceReportB),
            "surface detail output replays deterministically");
        check(surfaceReportA && surfaceReportA.tiles <= Math.floor(32 * 24 * 0.20),
            "surface detail respects its twenty percent upper bound");

        var protectedSurface = surfaceCase(81232, 0.18), protectedTiles = protectedSurface.tiles;
        var protectedCells = [
            {x:3,y:3,layer:"water"}, {x:5,y:3,layer:"riverBank"},
            {x:7,y:3,layer:"coast"}, {x:9,y:3,layer:"path"},
            {x:11,y:3,layer:"keepClear"}, {x:13,y:3,layer:"occupied"},
            {x:15,y:3,layer:"blocked"}, {x:17,y:3,layer:"outcrop"},
            {x:19,y:3,layer:"crossing"}
        ];
        for(var pc = 0; pc < protectedCells.length; ++pc) {
            var cell = protectedCells[pc];
            MapGen.Layers.Set(protectedSurface.context.Layers[cell.layer], cell.x, cell.y, 1);
            MapGen.Layers.Set(protectedSurface.context.Layers.owner, cell.x, cell.y,
                MapGen.Layers.Owner.OPEN);
        }
        var ownerCell = {x:21,y:3};
        MapGen.Layers.Set(protectedSurface.context.Layers.owner, ownerCell.x, ownerCell.y,
            MapGen.Layers.Owner.TREE);
        var beforeProtected = JSON.stringify(protectedTiles);
        var protectedReport = MapGen.Terrain.SurfaceDetail.Apply(
            protectedSurface.context, protectedTiles);
        for(var pcheck = 0; pcheck < protectedCells.length; ++pcheck) {
            var pcell = protectedCells[pcheck];
            check(protectedTiles[pcell.x][pcell.y] === 123,
                "surface detail preserves protected " + protectedCells[pcheck].layer + " cell");
        }
        check(protectedTiles[ownerCell.x][ownerCell.y] === 123,
            "surface detail preserves non-open owner cell");
        check(protectedReport && JSON.stringify(protectedTiles) !== beforeProtected,
            "surface detail still paints eligible cells beside protected cells");

        var whitelist = MapGen.Terrain.SurfaceDetail.Stamps, changedIds = {};
        for(var wi = 0; wi < whitelist.length; ++wi)
            for(var wj = 0; wj < whitelist[wi].length; ++wj) changedIds[whitelist[wi][wj]] = true;
        var complete = true;
        for(var tx = 0; tx < protectedSurface.context.Width; ++tx)
            for(var ty = 0; ty < protectedSurface.context.Height; ++ty) {
                var tid = protectedTiles[tx][ty];
                if(tid !== 123 && !changedIds[tid]) complete = false;
                if(tid === 28 && protectedTiles[tx + 1] && protectedTiles[tx + 1][ty] !== 29) complete = false;
                if(tid === 29 && (!protectedTiles[tx - 1] || protectedTiles[tx - 1][ty] !== 28)) complete = false;
            }
        check(complete, "surface detail writes only complete whitelisted stamps");

        var zeroSurface = surfaceCase(81231, 0);
        check(MapGen.Terrain.SurfaceDetail.Apply(zeroSurface.context, zeroSurface.tiles) === null &&
            JSON.stringify(zeroSurface.tiles) === JSON.stringify(surfaceCase(81231, 0).tiles),
            "zero surface density is an exact opt-out");

        function iceSurfaceCase() {
            var c = context(91233, "grammar_ice", {Width:32, Height:24, AspectRatioPalette:[],
                VisualComposition:false, SurfaceDetailCoverage:0.5});
            var tiles = MapGen.Layers.Create(c.Width, c.Height, 0);
            for(var pc = 0; pc < protectedCells.length; ++pc) {
                var cell = protectedCells[pc];
                MapGen.Layers.Set(c.Layers[cell.layer], cell.x, cell.y, 1);
            }
            tiles[3][7] = 42; // Actual shore art must remain intact even without a layer flag.
            return {context:c, tiles:tiles};
        }
        var snowA = iceSurfaceCase(), snowB = iceSurfaceCase();
        var snowReport = MapGen.Terrain.SurfaceDetail.Apply(snowA.context, snowA.tiles);
        MapGen.Terrain.SurfaceDetail.Apply(snowB.context, snowB.tiles);
        check(snowReport.tiles > 0 && snowReport.tiles <= Math.floor(32 * 24 * 0.04) &&
            JSON.stringify(snowA.tiles) === JSON.stringify(snowB.tiles),
            "snow rocks replay deterministically within the four-percent cap");
        var snowProtected = snowA.tiles[3][7] === 42, snowSeparated = true, snowPalette = true;
        for(var sp = 0; sp < protectedCells.length; ++sp) {
            var protectedSnow = protectedCells[sp];
            if(snowA.tiles[protectedSnow.x][protectedSnow.y] !== 0) snowProtected = false;
        }
        for(var ix = 1; ix < 31; ++ix) for(var iy = 1; iy < 23; ++iy) {
            var snowTile = snowA.tiles[ix][iy];
            if(snowTile === 0 || ix === 3 && iy === 7) continue;
            var snowAllowed = false;
            for(var sw = 0; sw < MapGen.Terrain.SurfaceDetail.IceStamps.length; ++sw)
                if(MapGen.Terrain.SurfaceDetail.IceStamps[sw][0] === snowTile) snowAllowed = true;
            if(!snowAllowed) snowPalette = false;
            for(var ny = iy - 1; ny <= iy + 1; ++ny) for(var nx = ix - 1; nx <= ix + 1; ++nx)
                if((nx !== ix || ny !== iy) && !(nx === 3 && ny === 7) && snowA.tiles[nx][ny] !== 0)
                    snowSeparated = false;
        }
        check(snowProtected, "snow details preserve every protected layer and actual shore tiles");
        check(snowSeparated && snowPalette, "snow details use separated complete whitelisted rock stamps");

        var landscapeSource = MapGen.ProfileCompositions.grammar_jungle;
        var landscapeSnapshot = JSON.stringify(landscapeSource);
        var landscapeChoices = MapGen.ProfileCompositions.ForProfile("grammar_jungle", {}, null);
        var dryWeight = 0, totalWeight = 0;
        for(var lc = 0; lc < landscapeChoices.length; ++lc) {
            var choice = landscapeChoices[lc]; totalWeight += choice.weight;
            if(choice.name === "inland_trails" || choice.name === "forest_labyrinth") {
                dryWeight += choice.weight;
                check(!choice.overrides.JungleLandform && !choice.overrides.RiverChance,
                    "dry landscape preserves inland terrain: " + choice.name);
            }
        }
        check(dryWeight / totalWeight >= 0.33 && dryWeight / totalWeight <= 0.67,
            "dry and wet jungle landscapes both retain substantial selection weight");
        check(JSON.stringify(landscapeSource) === landscapeSnapshot &&
            MapGen.ProfileCompositions.ForProfile("grammar_jungle", {VisualComposition:false}) === landscapeSource &&
            MapGen.ProfileCompositions.ForProfile("grammar_jungle", {}, {kind:"multiplayer"}) === landscapeSource,
            "landscape selection preserves shared data and legacy/multiplayer weights");
        var explicitLandscape = resolve(seed,"grammar_jungle",{CompositionVariants:[landscapeSource[1]]});
        check(explicitLandscape.CompositionVariant === "lake_basin",
            "explicit landscape choices bypass default reweighting");

        var cliffSizes = [[40,48],[48,64],[83,83],[160,77],[77,160]];
        var cliffShapes = ["flat","rising","falling","ridge","valley"], cliffCases = 0;
        var cliffsLegal = true, stairsLegal = true, regionsClear = true, shaped = {};
        var I = MapGen.Intent, atlas = Structures.Ice.Cliff;
        for(var cs = 0; cs < cliffSizes.length; ++cs) for(var sh = 0; sh < cliffShapes.length; ++sh)
            for(var sample = 0; sample < 8; ++sample) {
                var cc = {Width:cliffSizes[cs][0], Height:cliffSizes[cs][1], Seed:sample * 1234567, Log:[],
                    Profile:{TerrainType:Terrain.Types.Ice, RegionalIceCliff:true,
                        RegionalIceCliffShape:cliffShapes[sh]}};
                var cp = I.RegionalTerrain.PlanIceCliff(cc);
                if(!cp) { cliffsLegal = false; continue; }
                var im = I.Map.Create(cc.Width, cc.Height);
                I.RegionalTerrain.IceCliff(im, cp); cc.IntentMap = im;
                I.CliffTiles.SynthesizeCliffsFromIntent(cc);
                var cr = cc.Cliffs && cc.Cliffs[0]; ++cliffCases;
                if(!cr || cc.IntentCliffSynthesis.error || cr.columns.length !== cc.Width) {
                    cliffsLegal = false; continue;
                }
                if(!cr.stairs || cr.stairs.width !== 3 || cr.stairs.height !== 4) stairsLegal = false;
                var minTop = Infinity, maxTop = -Infinity;
                for(var ci = 0; ci < cr.columns.length; ++ci) {
                    var col = cr.columns[ci], prev = ci ? cr.columns[ci - 1] : null;
                    minTop = Math.min(minTop, col.topRowY); maxTop = Math.max(maxTop, col.topRowY);
                    if(col.topRowY < 22 || col.topRowY + 26 > cc.Height ||
                        prev && Math.abs(col.topRowY - prev.topRowY) > 1) cliffsLegal = false;
                    if(prev && prev.stripKey && col.stripKey &&
                        atlas.Adjacency[prev.stripKey].indexOf(col.stripKey) < 0) cliffsLegal = false;
                }
                if(maxTop > minTop) shaped[cliffShapes[sh]] = true;
                if(cp.regions[0].y + cp.regions[0].h > minTop - 3 ||
                    cp.regions[1].y < maxTop + 7) regionsClear = false;
            }
        check(cliffCases === 200 && cliffsLegal, "200 cliff courses synthesize complete legal atlas sequences");
        check(stairsLegal, "all cliff courses preserve a complete stair crossing");
        check(regionsClear, "settlement reservations clear the entire stepped cliff footprint");
        check(shaped.rising && shaped.falling && shaped.ridge && shaped.valley && !shaped.flat,
            "all four non-flat cliff shapes change elevation on fitting maps");

        resultFile.writeLine(JSON.stringify({ok:true, checks:checks.length,
            composition:first.VisualComposition, generated:true,
            clearingBodies:clearPlanA.bodies.length,
            bankRange:bankMax-bankMin}));
    } finally {
        resultFile.close();
    }
})();
