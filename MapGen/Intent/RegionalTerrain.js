var MapGen = MapGen || {};
MapGen.Intent = MapGen.Intent || {};

// Macro terrain and transit share one intent map. The native pathfinder fits
// routes after terrain, leaving water intact except at bounded crossings.
(function(I) {
    I.RegionalTerrain = {
        PlanIceTiers: function(c) {
            var W = c.Width, H = c.Height, composition = c.Profile.VisualComposition;
            if(!c.Profile.RegionalIceCliff || W < 44 || H < 76 ||
                (composition !== "cliff_country" && composition !== "lake_terraces"))
                return null;
            // A second face needs either a large canvas or a long portrait
            // map with depth for sites and encounters between the stairways.
            if(W * H < 6000 && H < 88) return null;
            var hash = MapGen.Random.HashTile(c.Seed,W,H,19541);
            if((W * H >= 6000 ? hash : hash >>> 8) % 3 === 0) return null;
            var stagger = hash & 8 ? 1 : -1;
            var shift = 0.10 + (hash >>> 8) % 61 / 1000;
            var bands = [];
            for(var i = 0; i < 2; ++i) {
                var top = i === 0 ? Math.round(H * 0.25) : Math.round(H * 0.71);
                var x = Math.round(W * (0.5 + (i === 0 ? stagger : -stagger) * shift));
                var shape = [ "rising", "falling", "ridge", "valley" ][(hash >>> (12+i*2))%4];
                var course = I.CliffCourse.Regional(c, top, x, false, {shape:shape,amplitude:3 + (hash >>> (18+i*2))%3});
                if(!course) return null;
                bands.push({top:course.top,course:course,crossing:{x:x + 1,y:course.top + 2}});
            }
            var north = bands[0].course, south = bands[1].course;
            return {bands:bands,regions:[
                {x:2,y:2,w:W-4,h:north.min-6},
                {x:2,y:north.max+8,w:W-4,h:south.min-north.max-12},
                {x:2,y:south.max+8,w:W-4,h:H-south.max-10}]};
        },

        PlanIceCliff: function(c) {
            var W = c.Width, H = c.Height;
            var hash = MapGen.Random.HashTile(c.Seed, 31, 67, 19501);
            if(c.Profile.RegionalIceCliff === false) return null;
            var required = c.Profile.RegionalIceCliff === true;
            var compact = required && H >= 44 && H < 48;
            if(W < (required ? 40 : 56) || (!compact && H < (required ? 48 : 72)) ||
                !required && (hash >>> 8) % 3 === 0) return null;
            var top = compact ? Math.floor(H * 0.45) :
                Math.max(22, Math.min(H - 26, Math.round(H * (hash % 2 ? 0.32 : 0.64))));
            var cross = Math.max(8, Math.min(W - 11, Math.round(W * (0.25 + (hash % 501) / 1000))));
            var course = I.CliffCourse.Regional(c, top, cross, compact);
            if(course) top = course.top;
            // Compact slopes stay close enough to the stair landing that
            // district centers can use the full depth of either terrace.
            var north = course && !compact ? course.min : top, south = course && !compact ? course.max : top;
            // Partition settlements around the reserved face, so forest
            // fields, anchors and building targets agree from the outset.
            return {top:top, course:course, compact:compact, crossing:{x:cross + 1,y:top + 2}, regions:[
                {x:2,y:2,w:W - 4,h:north - 6},
                {x:2,y:south + 8,w:W - 4,h:H - south - 10}]};
        },

        IceCliff: function(map, plan, bandIndex) {
            if(!plan) return null;
            var W = map.width, H = map.height, T = I.Terrain, M = I.Movement;
            var top = plan.top, cross = plan.crossing.x - 1;
            for(var x = 0; x < W; ++x) {
                top = plan.course ? plan.course.columns[x].topY : plan.top;
                var apron = Math.min(x, W - 1 - x) < 5 ? 7 : 3;
                for(var y = Math.max(0, top - apron); y <= Math.min(H - 1, top + 3 + apron); ++y) {
                    var at = y * W + x, face = y >= top && y <= top + 3;
                    var stair = face && x >= cross && x < cross + 3;
                    map.terrain[at] = face && !stair ? (y === top + 3 ? T.CLIFF_BODY : T.CLIFF_TOP) : T.LAND;
                    map.movement[at] = face && !stair ? M.BLOCKED : M.WALKABLE | M.KEEP_CLEAR;
                    if(stair) map.movement[at] |= M.CROSSING | M.ROUTE_PRIMARY;
                    map.owner[at] = face && !stair ? I.Owner.CLIFF : I.Owner.OPEN;
                }
            }
            var suffix = bandIndex === undefined ? "" : "." + bandIndex;
            var cliff = {id:"regional.cliff" + suffix, kind:"cliff", axis:plan.course ? "stepped" : "horizontal",
                topRowY:plan.top, bandY:plan.top + 3, stampHeight:4, waterClearance:3,
                terminalLandingWidth:5, terminalMaxClearance:7, cells:W * 4 - 12};
            if(plan.course) cliff.columns = plan.course.columns;
            if(suffix) cliff.stairOrigin = {x:cross,topY:plan.top};
            map.regions.push(cliff);
            map.regions.push({id:"regional.stairs" + suffix, kind:"crossing", at:{x:cross,y:plan.top + 2}, width:3, cells:12});
            return {top:plan.top, crossing:plan.crossing, shape:plan.course ? plan.course.shape : "flat"};
        },

        IceRoutes: function(c, map) {
            var W = map.width, H = map.height, T = I.Terrain, M = I.Movement;
            var links = c.RegionalPlan.links, regions = c.RegionalPlan.regions;
            var finder = MapGen.Connectivity, costs = [], cells = 0, crossings = 0;
            c._regionalSceneRoutes = [];
            function install(allowWater) {
                var flat = [], shore = new Uint8Array(W * H);
                // Build the bank clearance once per terrain change rather
                // than probing 25 neighbours for every cost-grid cell.
                for(var wy = 0; wy < H; ++wy) for(var wx = 0; wx < W; ++wx) {
                    if(map.terrain[wy * W + wx] !== T.WATER) continue;
                    for(var sy = Math.max(0, wy - 2); sy <= Math.min(H - 1, wy + 2); ++sy)
                        for(var sx = Math.max(0, wx - 2); sx <= Math.min(W - 1, wx + 2); ++sx)
                            shore[sy * W + sx] = 1;
                }
                for(var x = 0; x < W; ++x) {
                    costs[x] = [];
                    for(var y = 0; y < H; ++y) {
                        var at = y * W + x, terrain = map.terrain[at];
                        var cost = x < 2 || y < 2 || x >= W - 2 || y >= H - 2 ? Infinity : 1;
                        if(cost === Infinity || terrain === T.CLIFF_BODY || terrain === T.CLIFF_TOP) cost = Infinity;
                        else if(terrain === T.WATER) cost = allowWater ? 30 : Infinity;
                        else if(shore[at] && !(map.movement[at] & M.CROSSING))
                            cost = allowWater ? Math.max(cost, 4) : Infinity;
                        if(cost !== Infinity && cost === 1 && !(map.movement[at] & M.ROUTE_PRIMARY))
                            cost += (MapGen.Random.HashTile(c.Seed, Math.floor(x / 5), Math.floor(y / 5), 19511) % 101) / 100;
                        costs[x][y] = cost; flat[at] = cost;
                    }
                }
                finder.InstallNativeWalkCost(c, costs, flat);
            }
            install(false);
            for(var li = 0; li < links.length; ++li) {
                var link = links[li], from = regions[link.a].point, to = regions[link.b].point;
                var path = finder.FindPath(c, costs, from, to, "regional_terrain_route");
                var crossing = false, relaxed = false;
                if(!path) {
                    relaxed = true;
                    install(true);
                    path = finder.FindPath(c, costs, from, to, "regional_water_crossing");
                    if(!path) return null;
                    var run = 0, longest = 0;
                    for(var pi = 0; pi < path.length; ++pi) {
                        run = map.terrain[path[pi].y * W + path[pi].x] === T.WATER ? run + 1 : 0;
                        longest = Math.max(longest, run);
                    }
                    if(longest > 14) return null;
                    crossing = longest > 0;
                    if(crossing) ++crossings;
                }
                for(var p = 0; p < path.length; ++p) {
                    var point = path[p], wet = map.terrain[point.y * W + point.x] === T.WATER;
                    for(var oy = -1; oy <= 1; ++oy) for(var ox = -1; ox <= 1; ++ox) {
                        var px = point.x + ox, py = point.y + oy, index = py * W + px;
                        if(px < 0 || py < 0 || px >= W || py >= H) continue;
                        if(map.terrain[index] === T.CLIFF_BODY || map.terrain[index] === T.CLIFF_TOP) continue;
                        if(!crossing && map.terrain[index] === T.WATER) continue;
                        var bridge = wet || map.terrain[index] === T.WATER;
                        if(!(map.movement[index] & M.ROUTE_PRIMARY)) ++cells;
                        map.terrain[index] = T.LAND;
                        map.movement[index] = M.WALKABLE | M.KEEP_CLEAR | M.ROUTE_PRIMARY |
                            (map.movement[index] & (M.CROSSING | M.BRIDGE));
                        if(bridge) map.movement[index] |= M.CROSSING | M.BRIDGE;
                    }
                }
                // Restore dry costs after a crossing; subsequent links reuse
                // its narrow corridor instead of opening another wide gap.
                if(relaxed) install(false);
                c._regionalSceneRoutes.push({points:path});
            }
            return {cells:cells, crossings:crossings};
        }
    };
})(MapGen.Intent);
