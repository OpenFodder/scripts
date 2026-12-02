// Native-host contract for campaign regional composition.  The runner should
// invoke this after one accepted generic jungle campaign save, so the first
// group of checks observes the executable's actual MapGenContext.
(function() {
    var resultFile = new FileIO("mapgen_regional_contracts.json", false);
    var checks = [];

    function check(ok, message) {
        if(!ok) throw new Error("MapGen regional contract: " + message);
        checks.push(message);
    }

    function resolveContext(seed, name, overrides, gameMode) {
        var merged = overrides || {Width: 72, Height: 56, AspectRatioPalette: []};
        if(!merged.hasOwnProperty("VisualComposition")) {
            merged = JSON.parse(JSON.stringify(merged));
            merged.VisualComposition = false;
        }
        var profile = MapGen.Profiles.Resolve(name, merged,
            MapGen.Random.CreateSeeded(seed));
        return MapGen.Context.Create({Seed: seed, Profile: profile,
            GameMode: gameMode || MapGen.Context.GameModes.Campaign()});
    }

    function connected(plan) {
        var seen = {}, queue = [0];
        seen[0] = true;
        while(queue.length) {
            var at = queue.shift();
            for(var i = 0; i < plan.links.length; ++i) {
                var link = plan.links[i], next = -1;
                if(link.a === at) next = link.b;
                else if(link.b === at) next = link.a;
                if(next >= 0 && !seen[next]) {
                    seen[next] = true;
                    queue.push(next);
                }
            }
        }
        for(var region = 0; region < plan.regions.length; ++region)
            if(!seen[region]) return false;
        return true;
    }

    function planShape(plan) {
        var regions = [], spine = plan.spine || [];
        for(var i = 0; i < plan.regions.length; ++i) {
            var r = plan.regions[i];
            regions.push([r.x, r.y, r.w, r.h, r.kind]);
        }
        return JSON.stringify({regions: regions, spine: spine});
    }

    function validateGraph(plan, topology) {
        var count = plan.regions.length, seenEdges = {}, degree = [], spineEdges = {};
        for(var i = 0; i < count; ++i) degree[i] = 0;
        for(var linkIndex = 0; linkIndex < plan.links.length; ++linkIndex) {
            var link = plan.links[linkIndex];
            check(link.a >= 0 && link.a < count && link.b >= 0 && link.b < count &&
                link.a !== link.b, "regional graph link " + linkIndex + " is in bounds");
            var edgeKey = Math.min(link.a, link.b) + ":" + Math.max(link.a, link.b);
            check(!seenEdges[edgeKey], "regional graph has no duplicate links");
            seenEdges[edgeKey] = true;
            ++degree[link.a]; ++degree[link.b];
        }
        for(var spineIndex = 1; spineIndex < plan.spine.length; ++spineIndex) {
            var a = plan.spine[spineIndex - 1], b = plan.spine[spineIndex];
            var spineKey = Math.min(a, b) + ":" + Math.max(a, b);
            check(!!seenEdges[spineKey], "regional spine step follows a graph link");
            spineEdges[spineKey] = true;
        }
        if(topology === "circuit") {
            check(plan.links.length === count, "circuit has one cycle edge per region");
            for(var circuitIndex = 0; circuitIndex < count; ++circuitIndex)
                check(degree[circuitIndex] === 2, "circuit region degree is two");
        } else if(topology === "chain") {
            check(plan.links.length === count - 1 && plan.spine.length === count,
                "chain visits every district with no extra links");
            for(var chainIndex = 0; chainIndex < count; ++chainIndex)
                check(degree[chainIndex] >= 1 && degree[chainIndex] <= 2,
                    "chain has no hub or disconnected district");
        } else if(topology === "hub") {
            check(plan.links.length === count - 1, "hub has a tree edge per non-hub region");
            var hubDegree = 0;
            for(var hubIndex = 0; hubIndex < count; ++hubIndex)
                if(degree[hubIndex] > hubDegree) hubDegree = degree[hubIndex];
            check(hubDegree === count - 1, "hub has one degree-(n-1) region");
        }
    }

    try {
        OpenFodder.start();
        // These regional assertions are legacy fixtures. New composition
        // behavior is covered by MapGenVisualCompositionContracts instead.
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
        var plan = generated && generated.RegionalPlan;
        check(!!generated && !!plan && plan.regions.length >= 3,
            "generated context has at least three regional nodes");
        check(plan.links.length >= plan.regions.length - 1 && connected(plan),
            "generated regional links form one connected graph");
        check(plan.spine.length >= 3 && plan.spine[0] !== plan.spine[1] &&
            plan.spine[1] !== plan.spine[plan.spine.length - 1] &&
            plan.spine[0] !== plan.spine[plan.spine.length - 1],
            "generated spine has distinct start, support and objective regions");
        validateGraph(plan, plan.topology);
        var generatedStart = plan.regions[plan.spine[0]].point;
        var generatedObjective = plan.regions[plan.spine[plan.spine.length - 1]].point;
        check(generatedStart.x !== generatedObjective.x ||
            generatedStart.y !== generatedObjective.y,
            "generated start and objective points are distinct");

        for(var i = 0; i < plan.regions.length; ++i) {
            var r = plan.regions[i];
            check(r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0 &&
                r.x + r.w <= generated.Width && r.y + r.h <= generated.Height,
                "generated region " + i + " stays in map bounds");
            check(r.point && r.point.x >= 0 && r.point.y >= 0 &&
                r.point.x < generated.Width && r.point.y < generated.Height,
                "generated region " + i + " point stays in map bounds");
        }
        if(plan.maze !== null && plan.maze !== undefined) {
            var maze = plan.regions[plan.maze], blocked = 0, water = 0, path = 0;
            check(maze && maze.w * maze.h < generated.Width * generated.Height,
                "maze leaves non-maze map area");
            for(var x = maze.x + 2; x < maze.x + maze.w - 2; ++x)
                for(var y = maze.y + 2; y < maze.y + maze.h - 2; ++y) {
                    if(generated.Layers.water[x][y]) ++water;
                    if(generated.Layers.blocked[x][y]) ++blocked;
                    if(generated.Layers.path[x][y]) ++path;
                }
            var mazeInterior = Math.max(1, (maze.w - 4) * (maze.h - 4));
            check(water === 0 && blocked / mazeInterior >= 0.20 && path > 0,
                "maze contains meaningful blocked forest and route cells without water");
        }
        check(generated.Materialized && generated.LiveValidation &&
            generated.LiveValidation.ok === true,
            "generated regional context remains materialized and live-valid");

        var replayA = resolveContext(913640001, "grammar_jungle", {
            Width: 72, Height: 56, AspectRatioPalette: [], RegionalComposition: true
        });
        var replayB = resolveContext(913640001, "grammar_jungle", {
            Width: 72, Height: 56, AspectRatioPalette: [], RegionalComposition: true
        });
        MapGen.Layout.RegionIntents.Prepare(replayA);
        MapGen.Layout.RegionIntents.Prepare(replayB);
        check(JSON.stringify(replayA.RegionalPlan) === JSON.stringify(replayB.RegionalPlan),
            "fresh regional plans replay identically for same options");

        var disabled = resolveContext(913640001, "grammar_jungle", {
            Width: 72, Height: 56, AspectRatioPalette: [], RegionalComposition: false
        });
        MapGen.Layout.RegionIntents.Prepare(disabled);
        check(!disabled.RegionalPlan, "RegionalComposition false disables regional planning");
        var named = resolveContext(1, "grammar_jungle_maze");
        MapGen.Layout.RegionIntents.Prepare(named);
        check(!named.RegionalPlan,
            "named authored profile does not receive a generic regional plan");
        var multiplayer = resolveContext(1, "grammar_jungle", null,
            MapGen.Context.GameModes.Multiplayer());
        MapGen.Layout.RegionIntents.Prepare(multiplayer);
        check(!multiplayer.RegionalPlan,
            "multiplayer context does not receive a regional plan");

        var signatures = {};
        var geometries = {}, spines = {}, regionCounts = {};
        var topologies = {}, settlements = {}, forestShapes = {};
        for(var seed = 0; seed < 32; ++seed) {
            var varied = resolveContext(seed, "grammar_jungle", {
                Width: 72, Height: 56, AspectRatioPalette: [], RegionalComposition: true
            });
            MapGen.Layout.RegionIntents.Prepare(varied);
            signatures[planShape(varied.RegionalPlan)] = true;
            topologies[varied.RegionalPlan.topology] = true;
            settlements[varied.RegionalPlan.settlement] = true;
            forestShapes[varied.RegionalPlan.forestShape] = true;
            validateGraph(varied.RegionalPlan, varied.RegionalPlan.topology);
            var geometry = [], variedSpine = varied.RegionalPlan.spine || [];
            for(var regionIndex = 0; regionIndex < varied.RegionalPlan.regions.length; ++regionIndex) {
                var variedRegion = varied.RegionalPlan.regions[regionIndex];
                geometry.push([variedRegion.x, variedRegion.y, variedRegion.w,
                    variedRegion.h, variedRegion.kind]);
            }
            geometries[JSON.stringify(geometry)] = true;
            spines[JSON.stringify(variedSpine)] = true;
            regionCounts[varied.RegionalPlan.regions.length] = true;
        }
        check(Object.keys(signatures).length >= 4 && Object.keys(geometries).length >= 4 &&
            Object.keys(regionCounts).length >= 2,
            "regional bounds/kinds/spine vary across seeds beyond point jitter");
        check(Object.keys(spines).length >= 3,
            "regional spines vary across seeds");
        check(Object.keys(topologies).length >= 3 && topologies.branching &&
            topologies.chain && topologies.hub,
            "mission-specific branch, chain and hub topologies are reachable");
        check(Object.keys(settlements).length === 3 && settlements.compound &&
            settlements.camps && settlements.scattered,
            "all three regional settlement modes are reachable");
        check(Object.keys(forestShapes).length === 4 && forestShapes.groves &&
            forestShapes.belts && forestShapes.heartwood && forestShapes.rim,
            "all four regional forest shapes are reachable");

        // Generic regional districts deliberately use overlapping, gapped
        // neighbourhoods. This keeps the spatial contract separate from the
        // recursive partition required by the authored labyrinth.
        var districtPlans = {}, districtOverlap = 0, districtGap = 0, partitionPlans = 0;
        for(var districtSeed = 0; districtSeed < 16; ++districtSeed) {
            var district = resolveContext(7000 + districtSeed, "grammar_jungle", {
                Width: 72, Height: 56, AspectRatioPalette: [],
                RegionalComposition: true
            });
            district.Profile.CompositionVariant = "inland_trails";
            MapGen.Layout.RegionIntents.Prepare(district);
            var districtPlan = district.RegionalPlan, covered = {}, overlap = false;
            check(districtPlan && (districtPlan.arrangement === "districts" || districtPlan.arrangement === "partition"),
                "generic regional plan uses a supported arrangement");
            if(districtPlan.arrangement === "partition") { ++partitionPlans; continue; }
            districtPlans[planShape(districtPlan)] = true;
            for(var dr = 0; dr < districtPlan.regions.length; ++dr) {
                var dreg = districtPlan.regions[dr];
                check(dreg.point && dreg.point.x >= dreg.x &&
                    dreg.point.x < dreg.x + dreg.w &&
                    dreg.point.y >= dreg.y &&
                    dreg.point.y < dreg.y + dreg.h,
                    "district region point stays inside its region");
                for(var dy = dreg.y; dy < dreg.y + dreg.h; ++dy)
                    for(var dx = dreg.x; dx < dreg.x + dreg.w; ++dx) {
                        var dkey = dx + "," + dy;
                        if(covered[dkey]) overlap = true;
                        covered[dkey] = true;
                    }
            }
            if(overlap) ++districtOverlap;
            var insetCells = 0;
            for(var iy = 2; iy < district.Height - 2; ++iy)
                for(var ix = 2; ix < district.Width - 2; ++ix)
                    if(!covered[ix + "," + iy]) ++insetCells;
            if(insetCells) ++districtGap;
        }
        check(partitionPlans > 0 && Object.keys(districtPlans).length >= 4 && districtOverlap > 0 &&
            districtGap > 0, "district geometry has overlap and wilderness gaps");

        var mazePlanContext = resolveContext(7001, "grammar_jungle", {
            Width: 72, Height: 56, AspectRatioPalette: [],
            RegionalComposition: true
        });
        mazePlanContext.Profile.CompositionVariant = "forest_labyrinth";
        MapGen.Layout.RegionIntents.Prepare(mazePlanContext);
        check(mazePlanContext.RegionalPlan &&
            mazePlanContext.RegionalPlan.arrangement === "partition" &&
            mazePlanContext.RegionalPlan.maze !== null,
            "forest labyrinth retains partition arrangement and maze region");

        // Water geography is a pure seeded shape source. Check replay and
        // positive, finite samples without coupling this contract to exact
        // ellipse weights or implementation constants.
        var waterKinds = {}, waterShapes = {}, waterFinite = true;
        var lakeComponents = {};
        for(var waterSeed = 0; waterSeed < 32; ++waterSeed) {
            var wa = MapGen.Layout.WaterGeography.Plan(
                MapGen.Random.CreateSeeded(8100 + waterSeed));
            var wb = MapGen.Layout.WaterGeography.Plan(
                MapGen.Random.CreateSeeded(8100 + waterSeed));
            check(JSON.stringify(wa) === JSON.stringify(wb),
                "water geography replays deterministically");
            waterKinds[wa.kind] = true;
            var positives = 0, adjacentPositive = false, signature = [];
            for(var wy = 0; wy <= 16; ++wy) for(var wx = 0; wx <= 16; ++wx) {
                var score = MapGen.Layout.WaterGeography.Score(wa,
                    wx / 16, wy / 16);
                if(!isFinite(score)) waterFinite = false;
                if(score > 0) ++positives;
                if(score > 0 && wx > 0 && signature[signature.length - 1]) adjacentPositive = true;
                signature.push(score > 0 ? 1 : 0);
            }
            check(positives > 1 && adjacentPositive,
                "water geography produces a continuous positive sample");
            if(wa.kind === "lakes") {
                var visitedWater = {}, components = 0;
                for(var startWater = 0; startWater < signature.length; ++startWater) {
                    if(!signature[startWater] || visitedWater[startWater]) continue;
                    ++components;
                    var waterQueue = [startWater]; visitedWater[startWater] = true;
                    for(var waterHead = 0; waterHead < waterQueue.length; ++waterHead) {
                        var atWater = waterQueue[waterHead], waterX = atWater % 17;
                        var neighbours = [waterX > 0 ? atWater - 1 : -1,
                            waterX < 16 ? atWater + 1 : -1, atWater - 17, atWater + 17];
                        for(var wn = 0; wn < neighbours.length; ++wn) {
                            var nextWater = neighbours[wn];
                            if(nextWater >= 0 && nextWater < signature.length &&
                                signature[nextWater] && !visitedWater[nextWater]) {
                                visitedWater[nextWater] = true; waterQueue.push(nextWater);
                            }
                        }
                    }
                }
                lakeComponents[components] = true;
            }
            waterShapes[signature.join("")] = true;
        }
        check(waterFinite && Object.keys(waterKinds).length >= 3 &&
            Object.keys(waterShapes).length >= 4,
            "water geography has finite, distinct seeded shapes");
        check(lakeComponents[1] && Object.keys(lakeComponents).length >= 3,
            "lake districts include one basin and several distinct water-body counts");

        var forestReplay = resolveContext(913640001, "grammar_jungle", {
            Width: 72, Height: 56, AspectRatioPalette: [], RegionalComposition: true
        });
        MapGen.Layout.RegionIntents.Prepare(forestReplay);
        var firstForestScore = MapGen.Layout.RegionIntents.ForestScore(forestReplay, 0, 0, 0.25);
        var forestField = forestReplay._regionalForestField;
        var secondForestScore = MapGen.Layout.RegionIntents.ForestScore(forestReplay, 0, 0, 0.25);
        check(!!forestField && forestField === forestReplay._regionalForestField &&
            isFinite(firstForestScore) && firstForestScore === secondForestScore,
            "regional forest score cache is finite, deterministic and immutable");

        // A macro forest must not turn back into one grove per region when
        // the route planner partitions the map differently.
        ["groves", "heartwood", "rim", "belts"].forEach(function(shape) {
            var c = resolveContext(913640001, "grammar_jungle", {
                Width: 72, Height: 56, AspectRatioPalette: [], ForestShape: shape
            });
            MapGen.Layout.RegionIntents.Prepare(c);
            var before = MapGen.Layout.RegionIntents.ForestField(c);
            c.RegionalPlan.regions = c.RegionalPlan.regions.slice(0, 1);
            c.RegionalPlan.regions[0].point.x += 25;
            var after = MapGen.Layout.RegionIntents.ForestField(c), same = true, min = Infinity, max = -Infinity;
            for(var i = 0; i < before.length; ++i) {
                if(before[i] !== after[i] || !isFinite(after[i])) same = false;
                min = Math.min(min, after[i]); max = Math.max(max, after[i]);
            }
            check(same && max - min > 0.5,
                shape + " retains a nonuniform map-scale forest independently of region groves");
            check(min >= -0.000001 && max <= 1.000001,
                shape + " has the same normalized score range as the other forest shapes");
            check(c.RegionalPlan.forestGeometry.bodies.length >= 1 &&
                c.RegionalPlan.forestGeometry.bodies.length <= 7,
                shape + " bounds the number of woodland bodies or clearings");
        });
        var openSpace = resolveContext(913640001, "grammar_jungle", {
            Width: 72, Height: 56, AspectRatioPalette: [], PreserveForestOpenSpace: true
        });
        MapGen.Layout.RegionIntents.Prepare(openSpace);
        var cover = MapGen.Terrain.Cover;
        check(!cover.SupportsOpenAreaBreakup(openSpace) &&
            cover.ApplyPerimeterCover(openSpace).stamped === 0 &&
            cover.ApplyOpenFieldScreens(openSpace, 1).stamped === 0,
            "macro clear space survives global fill and perimeter passes");
        openSpace.Profile.PreserveForestOpenSpace = false;
        check(cover.SupportsOpenAreaBreakup(openSpace),
            "explicit override restores open-area breakup");

        var groveSizes = [];
        [72, 144].forEach(function(width) {
            var c = resolveContext(913640001, "grammar_jungle", {
                Width: width, Height: 56, AspectRatioPalette: [], ForestShape: "groves"
            });
            MapGen.Layout.RegionIntents.Prepare(c);
            var bodies = MapGen.Layout.ForestGeography.Plan(c).bodies;
            groveSizes.push(bodies.map(function(b) { return [b.rx, b.ry]; }));
        });
        check(JSON.stringify(groveSizes[0]) === JSON.stringify(groveSizes[1]),
            "longer maps preserve grove dimensions in tiles rather than stretching each grove");
        var cappedForest = resolveContext(44117, "grammar_jungle", {
            Width: 72, Height: 56, AspectRatioPalette: [], ForestShape: "belts", ForestShapeBands: 300
        });
        MapGen.Layout.RegionIntents.Prepare(cappedForest);
        check(MapGen.Layout.ForestGeography.Plan(cappedForest).bodies.length === 7,
            "forest body count stays bounded even with an excessive band override");
        var forestArrangements = {};
        for(var forestSeed = 0; forestSeed < 32; ++forestSeed) {
            var woodland = resolveContext(forestSeed, "grammar_jungle", {
                Width: 72, Height: 56, AspectRatioPalette: [], ForestShape: "groves"
            });
            MapGen.Layout.RegionIntents.Prepare(woodland);
            forestArrangements[MapGen.Layout.ForestGeography.Plan(woodland).arrangement] = true;
        }
        check(Object.keys(forestArrangements).length === 3,
            "clustered, scattered and separated woodland arrangements are all reachable");

        // Simulate dried terrain retaining its water/beach ownership. Repairs
        // must grow countable trees without consuming reserved or rocky cells.
        var growth = MapGen.Context.Create({Seed:1, Profile:{Width:16, Height:16,
            MinTreeCoverage:0.125, TreeCoverOnCoast:true, OuterCoverClearance:0}});
        var L = MapGen.Layers, repair = MapGen.Repair;
        for(var gx = 0; gx < 16; ++gx) for(var gy = 0; gy < 16; ++gy)
            growth.Layers.owner[gx][gy] = gx >= 4 && gx <= 11 && gy >= 4 && gy <= 11 ?
                L.Owner.OPEN : L.Owner.WATER;
        growth.Layers.outcrop[7][7] = 1;
        growth.Layers.owner[8][8] = L.Owner.BEACH;
        growth.Layers.coast[8][8] = 1;
        growth.Layers.occupied[5][5] = 1;
        growth.Layers.path[10][10] = 1;
        growth.Layers.blocked[6][6] = 1;
        growth.Layers.owner[6][6] = L.Owner.TREE;
        MapGen.Layout.Reservations.Rect(growth, {minX:9,maxX:9,minY:9,maxY:9},
            MapGen.Layout.Reservations.CLEAR);
        check(!repair.CanGrowTreeAt(growth, 3, 7) && !repair.CanGrowTreeAt(growth, 8, 8),
            "dried water and beach claims do not inflate tree growth capacity");
        check(!repair.CanGrowTreeAt(growth, 7, 7),
            "outcrops cannot count as tree growth");
        check(repair.TreeGrowthCapacity(growth) === 59,
            "capacity includes existing trees and only countable growth sites");
        repair.GrowTreesToTarget(growth);
        check(MapGen.Metrics.TreeBlockedCount(growth) === 32,
            "tree repair reaches its measured coverage target");
        check(repair.TreeGrowthCapacity(growth) === 59,
            "tree repair preserves total legal growth capacity");
        check(!growth.Layers.blocked[3][7] && !growth.Layers.blocked[7][7] && !growth.Layers.blocked[8][8] &&
            !growth.Layers.blocked[9][9] && !growth.Layers.blocked[5][5] && !growth.Layers.blocked[10][10],
            "tree repair preserves rock, coast, reservation, object and route exclusions");

        resultFile.writeLine(JSON.stringify({ok: true, checks: checks.length,
            generated: true, distinctSeedPlans: Object.keys(signatures).length}));
    } finally {
        resultFile.close();
    }
})();
