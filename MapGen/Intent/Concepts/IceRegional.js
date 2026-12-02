var MapGen = MapGen || {};
MapGen.Intent = MapGen.Intent || {};

// Regional ice uses the shared graph and forest fields. Intent reservations
// remain authoritative, and the existing ice renderer owns all shore art.
(function(I) {
    var T = I.Terrain, M = I.Movement, C = I.Claim, O = I.Owner;

    function offshoreIsland(c, map, water, basin) {
        var W = c.Width, H = c.Height, edge = basin.edge;
        var hash = MapGen.Random.HashTile(c.Seed, W, H, 24721);
        if(hash % 3 === 0)
            return null;
        var horizontal = edge < 2, length = horizontal ? W : H;
        var longRadius = 6 + (hash >>> 4) % 4, shortRadius = 5 + (hash >>> 8) % 2;
        var rx, ry;
        // Leave enough open water for separate bank rings at the island and
        // mainland. Try a narrower island only when the whole rim still fits.
        var gap = 3, best = null, bestScore = -Infinity;
        var preferredAlong = length * (0.25 + ((hash >>> 12) % 501) / 1000);
        while(!best && shortRadius >= 4) {
            rx = horizontal ? longRadius : shortRadius;
            ry = horizontal ? shortRadius : longRadius;
            for(var y = ry + gap + 1; y < H - ry - gap - 1; ++y)
                for(var x = rx + gap + 1; x < W - rx - gap - 1; ++x) {
                    if(!water[y * W + x]) continue;
                    var fits = true;
                    for(var dy = -ry-gap; fits && dy <= ry+gap; ++dy)
                        for(var dx = -rx-gap; dx <= rx+gap; ++dx)
                            if(!water[(y+dy)*W+x+dx]) { fits = false; break; }
                    if(!fits) continue;
                    var along = horizontal ? x : y;
                    var inward = edge === 0 ? y : edge === 1 ? H-1-y : edge === 2 ? x : W-1-x;
                    var score = -Math.abs(preferredAlong - along) - inward * 0.45;
                    if(score > bestScore) { best = {x:x,y:y}; bestScore = score; }
                }
            if(!best) --shortRadius;
        }
        if(!best) return null;
        var cells = 0, phase = (hash >>> 16) / 65536 * Math.PI * 2;
        for(var iy = -ry; iy <= ry; ++iy) for(var ix = -rx; ix <= rx; ++ix) {
            var u = (horizontal ? ix : iy) / longRadius, v = (horizontal ? iy : ix) / shortRadius;
            v += 0.20 * Math.sin(u * 3 + phase);
            var radius = u * u + v * v;
            if(radius > 1) continue;
            water[(best.y+iy)*W+best.x+ix] = 0;
            if(radius <= 0.40)
                I.Map.AddMovement(map, best.x+ix, best.y+iy, M.KEEP_CLEAR);
            ++cells;
        }
        return {x:best.x,y:best.y,cells:cells};
    }

    function reserveTerraceApproach(c, map, cliff, water) {
        var start = map.anchors.start, W = map.width, H = map.height;
        var apron = {x:cliff.crossing.x, y:cliff.top + (start.y < cliff.top ? -2 : 6)};
        var costs = [], flat = [], finder = MapGen.Connectivity;
        // Give the shore fitter room for banks on both sides of a neck.
        var margin = 3;
        var nearWater = new Uint8Array(W * H);
        for(var wy = 0; wy < H; ++wy) for(var wx = 0; wx < W; ++wx) {
            if(!water[wy * W + wx]) continue;
            for(var by = Math.max(0, wy - margin); by <= Math.min(H - 1, wy + margin); ++by)
                for(var bx = Math.max(0, wx - margin); bx <= Math.min(W - 1, wx + margin); ++bx)
                    nearWater[by * W + bx] = 1;
        }
        function route(carve) {
            for(var x = 0; x < W; ++x) {
                costs[x] = [];
                for(var y = 0; y < H; ++y) {
                    var at = y * W + x, type = map.terrain[at];
                    var solid = type === T.CLIFF_BODY || type === T.CLIFF_TOP;
                    var border = x < 2 || x >= W - 2 || y < 2 || y >= H - 2;
                    var cost = solid || border ? Infinity :
                        water[at] ? (carve ? 30 : Infinity) :
                        nearWater[at] ? (carve ? 4 : Infinity) : 1;
                    costs[x][y] = cost;
                    flat[at] = cost;
                }
            }
            finder.InstallNativeWalkCost(c, costs, flat);
            return finder.FindPath(c, costs, start, apron, "ice_terrace_approach");
        }
        if(route(false))
            return 0;
        var path = route(true) || [], removed = 0;
        for(var i = 0; i < path.length; ++i) {
            var point = path[i];
            for(var y = Math.max(0, point.y - margin); y <= Math.min(H - 1, point.y + margin); ++y) {
                for(var x = Math.max(0, point.x - margin); x <= Math.min(W - 1, point.x + margin); ++x) {
                    var at = y * W + x;
                    if(water[at]) {
                        water[at] = 0;
                        ++removed;
                    }
                    if(map.terrain[at] === T.LAND)
                        I.Map.AddMovement(map, x, y, M.WALKABLE | M.KEEP_CLEAR |
                            (x === point.x && y === point.y ? M.ROUTE_PRIMARY : 0));
                }
            }
        }
        return removed;
    }

    function author(plan, map, rngs, c) {
        var W = map.width, H = map.height;
        var random = MapGen.Layout.WaterGeography.Random(c,rngs.terrain,24717);
        var angle = random.Float(0, Math.PI), co = Math.cos(angle), si = Math.sin(angle);
        var phase = random.Float(0, Math.PI * 2), edge = random.Int(0, 3);
        var basin = MapGen.Layout.WaterGeography.Plan(random, W, H, c.Profile.SceneForests,c.Profile.WaterBodyKind);
        basin.detailed=!!c.Profile.WaterBodyKind;
        var cliffPlan = I.RegionalTerrain.PlanIceTiers(c) || I.RegionalTerrain.PlanIceCliff(c);
        var districts = cliffPlan ? cliffPlan.regions : null;
        if(c.Profile.VisualComposition === "coastal_shelf" && basin.kind === "inlets") {
            basin.shelf = 0.14;
            basin.depth *= 1.18;
            basin.waterFraction = 0.29 + MapGen.Random.HashTile(c.Seed, W, H, 24719) / 4294967296 * 0.10;
            var horizontalShore = basin.edge < 2;
            var inset = Math.ceil((horizontalShore ? H : W) * 0.36);
            // Put the districts behind the shoreline before they acquire
            // anchors. Otherwise every site cuts a shallow bite into the bay.
            var land = {x:2, y:2, w:W - 4, h:H - 4};
            if(horizontalShore) {
                land.h -= inset;
                if(basin.edge === 0) land.y += inset;
            } else {
                land.w -= inset;
                if(basin.edge === 2) land.x += inset;
            }
            districts = [land];
        }
        MapGen.Layout.RegionIntents.Prepare(c, districts);
        var regional = c.RegionalPlan;
        if(!regional) return I.AuthorResult.Fail(I.AuthorReason.InsufficientOpenArea);
        var regions = regional.regions, spine = regional.spine;
        var mode = c.Profile.RegionalIceTerrain;
        regional.landscape = mode;
        map.regions = [];
        var tiers = cliffPlan && cliffPlan.bands, cliffs = [];
        if(tiers) {
            for(var band = 0; band < tiers.length; ++band)
                cliffs.push(I.RegionalTerrain.IceCliff(map, tiers[band], band));
        } else if(cliffPlan) {
            cliffs.push(I.RegionalTerrain.IceCliff(map, cliffPlan));
        }
        function anchor(point, owner) {
            for(var y = point.y - 2; y <= point.y + 2; ++y)
                for(var x = point.x - 2; x <= point.x + 2; ++x) {
                    I.Map.AddClaim(map, x, y, C.SPAWN_SAFE);
                    I.Map.AddMovement(map, x, y, M.WALKABLE | M.KEEP_CLEAR);
                }
            I.Map.SetOwner(map, point.x, point.y, owner);
        }
        map.anchors = {start: regions[spine[0]].point,
            objective: regions[spine[spine.length - 1]].point,
            support: regions[spine[Math.floor(spine.length / 2)]].point};
        anchor(map.anchors.start, O.PLAYER_SPAWN);
        anchor(map.anchors.objective, O.STRUCTURE);

        // Dilated reservations leave room for complete snow/shallow banks.
        // Small isolated proposals are removed before any tile fitting runs.
        var protectedCells = new Uint8Array(W * H), water = new Uint8Array(W * H);
        for(var py = 0; py < H; ++py) for(var px = 0; px < W; ++px) {
            if(!(map.movement[py * W + px] & M.KEEP_CLEAR)) continue;
            for(var dy = -2; dy <= 2; ++dy) for(var dx = -2; dx <= 2; ++dx) {
                var ax = px + dx, ay = py + dy;
                if(ax >= 0 && ay >= 0 && ax < W && ay < H) protectedCells[ay * W + ax] = 1;
            }
        }
        for(var ri = 0; ri < regions.length; ++ri) {
            var point = regions[ri].point;
            for(var sy = Math.max(0, point.y - 7); sy <= Math.min(H - 1, point.y + 7); ++sy)
                for(var sx = Math.max(0, point.x - 7); sx <= Math.min(W - 1, point.x + 7); ++sx)
                    if((sx - point.x) * (sx - point.x) + (sy - point.y) * (sy - point.y) <= 49)
                        protectedCells[sy * W + sx] = 1;
        }
        if(c.Profile.WaterBodyKind) mode=basin.kind;
        if(c.Profile.WaterBodyKind && mode==="inlets") {
            // Bend the coast around objective ground before hard reservations
            // cut it. Each dry headland stays attached to the mainland.
            basin.shoreSites=[];
            for(var site=0;site<regions.length;++site) {
                var point=regions[site].point, nx=point.x/(W-1), ny=point.y/(H-1);
                basin.shoreSites.push({along:basin.edge<2 ? nx : ny,
                    inward:basin.edge===0 ? ny : basin.edge===1 ? 1-ny : basin.edge===2 ? nx : 1-nx,
                    margin:10/(basin.edge<2 ? H-1 : W-1),length:basin.edge<2 ? W-1 : H-1});
            }
        }
        regional.landscape=mode;
        if(c.Profile.WaterBodyKind || mode === "lakes" || mode === "woodland") regional.waterGeography = basin;
        var proposals = [];
        for(var wy = 0; wy < H; ++wy) for(var wx = 0; wx < W; ++wx) {
            if(protectedCells[wy * W + wx]) continue;
            var nx = wx / (W - 1), ny = wy / (H - 1), score = -10;
            var u = (nx - 0.5) * co + (ny - 0.5) * si;
            var v = (ny - 0.5) * co - (nx - 0.5) * si;
            if(c.Profile.WaterBodyKind) {
                score=MapGen.Layout.WaterGeography.Score(basin,nx,ny);
            } else if(mode === "inlets") {
                var along = edge < 2 ? nx : ny;
                var inward = edge === 0 ? ny : edge === 1 ? 1 - ny : edge === 2 ? nx : 1 - nx;
                var coast = 0.10 + 0.12 * (1 + Math.sin(along * Math.PI * 3 + phase));
                score = (coast - inward) * 5;
            } else if(mode === "river_loop") {
                var bend = 0.08 * Math.sin(v * 8 + phase);
                var fork = Math.max(0, 1 - Math.abs(v) * 2.8) * 0.15;
                score = (0.065 - Math.min(Math.abs(u - bend - fork), Math.abs(u - bend + fork))) * 10;
            } else {
                score = MapGen.Layout.WaterGeography.Score(basin, nx, ny);
            }
            if(!basin.shoreSites || score>0) proposals.push({i: wy * W + wx, score: score});
        }
        proposals.sort(function(a, b) { return b.score - a.score || a.i - b.i; });
        // Leave headroom for the renderer's wider shallow-water transitions.
        var budget = Math.floor(W * H * Math.min(c.Profile.RegionalIceWaterCoverage,
            c.Profile.MaxWaterCoverage * 0.78,
            tiers ? 0.22 : cliffPlan && cliffPlan.compact ? 0.17 : 1,
            c.Profile.WaterBodyKind && basin.waterFraction !== undefined ? basin.waterFraction :
                mode === "lakes" && basin.segments ? basin.waterFraction : 1));
        regional.waterCoverageTarget = budget / (W * H);
        for(var wi = 0; wi < Math.min(budget, proposals.length); ++wi) water[proposals[wi].i] = 1;
        var island = c.Profile.VisualComposition === "coastal_shelf" && basin.kind === "inlets" ?
            offshoreIsland(c, map, water, basin) : null;
        var seen = new Uint8Array(W * H), waterCells = 0;
        for(var start = 0; start < water.length; ++start) {
            if(!water[start] || seen[start]) continue;
            var queue = [start]; seen[start] = 1;
            for(var qi = 0; qi < queue.length; ++qi) {
                var at = queue[qi], qx = at % W, qy = Math.floor(at / W);
                var neighbours = [qx > 0 ? at - 1 : -1, qx + 1 < W ? at + 1 : -1,
                    qy > 0 ? at - W : -1, qy + 1 < H ? at + W : -1];
                for(var ni = 0; ni < 4; ++ni) {
                    var next = neighbours[ni];
                    if(next >= 0 && water[next] && !seen[next]) { seen[next] = 1; queue.push(next); }
                }
            }
            if(queue.length < 18) { for(var rm = 0; rm < queue.length; ++rm) water[queue[rm]] = 0; }
            else waterCells += queue.length;
        }
        for(var ci = 0; ci < cliffs.length; ++ci)
            waterCells -= reserveTerraceApproach(c, map, cliffs[ci], water);
        for(var yy = 0; yy < H; ++yy) for(var xx = 0; xx < W; ++xx) {
            var index = yy * W + xx;
            if(map.terrain[index] === T.CLIFF_BODY || map.terrain[index] === T.CLIFF_TOP) continue;
            if(water[index]) {
                I.Map.SetTerrain(map, xx, yy, T.WATER);
                I.Map.AddMovement(map, xx, yy, M.BLOCKED);
            } else {
                I.Map.AddMovement(map, xx, yy, M.WALKABLE);
                if(map.movement[index] & M.KEEP_CLEAR) continue;
                var bank = false;
                for(var by = Math.max(0, yy - 1); by <= Math.min(H - 1, yy + 1); ++by)
                    for(var bx = Math.max(0, xx - 1); bx <= Math.min(W - 1, xx + 1); ++bx)
                        if(water[by * W + bx]) bank = true;
                if(bank) I.Map.SetTerrain(map, xx, yy, T.RIVERBANK);
            }
        }
        var route = I.RegionalTerrain.IceRoutes(c, map);
        if(!route) return I.AuthorResult.Fail(I.AuthorReason.NoValidTransit,
            [I.AuthorResult.Diagnostic("ice_regional.routes", "No dry route or bounded crossing fits the terrain")]);
        // Smooth spatial fields grow substantial bodies, avoiding per-cell
        // scatter which is mostly discarded by the ice tree tile grammar.
        MapGen.Layout.RouteScenes.Prepare(c,map);
        var field = MapGen.Layout.RegionIntents.ForestField(c,map), scores = [];
        for(var fy = 3; fy < H - 3; ++fy) for(var fx = 3; fx < W - 3; ++fx) {
            var fi = fy * W + fx;
            if(map.terrain[fi] !== T.LAND || map.movement[fi] & M.KEEP_CLEAR ||
                c._sceneForestField && !field[fi]) continue;
            var noise = Math.sin(fx * 0.19 + phase) * Math.cos(fy * 0.17 - phase) * 0.12;
            scores.push({i: fi, score: field[fi] + noise});
        }
        scores.sort(function(a, b) { return b.score - a.score || a.i - b.i; });
        // Small maps lose a larger share of canopy to routes and building
        // clearings, and water introduces additional shore pruning. Grow
        // complete bodies with headroom for both sources of lost canopy.
        var forestCoverage = c.Profile.TreeCoverage + (W * H < 3200 ? 0.05 : 0) +
            waterCells / (W * H) * 0.15;
        var target = c._sceneForestField ? scores.length :
            Math.min(scores.length, Math.floor(W * H * forestCoverage));
        for(var ti = 0; ti < target; ++ti) {
            var cell = scores[ti].i;
            I.Map.SetTerrain(map, cell % W, Math.floor(cell / W), T.FOREST);
            I.Map.ClearMovement(map, cell % W, Math.floor(cell / W), M.WALKABLE);
            I.Map.AddMovement(map, cell % W, Math.floor(cell / W), M.BLOCKED);
            I.Map.SetOwner(map, cell % W, Math.floor(cell / W), O.TREE);
        }
        // This concept already ranks a complete, coherent forest mask. A
        // second patch-and-grow allocation thins it into unrelated fragments
        // and can discard most of a small map's authored cover budget.
        if(c.Profile.ForestUseAuthoredMask === undefined)
            c.Profile.ForestUseAuthoredMask = true;
        map.regions = map.regions.concat([{id: "regional.routes", kind: "route", cells: route.cells},
            {id: "regional.water", kind: mode, cells: waterCells},
            {id: "regional.forest", kind: "forest", cells: target}]);
        c.IntentStyleContract = {style: c.Profile.GrammarIceLayoutStyle, landscape: mode,
            topology: regional.topology, waterCells: waterCells,
            cliff:cliffs[0] || null, waterCrossings:route.crossings};
        if(tiers) c.IntentStyleContract.cliffBands = cliffs;
        if(island) c.IntentStyleContract.offshoreIsland = island;
        return I.AuthorResult.Ok([]);
    }

    I.RegisterConcept({id: "ice_regional", biome: "ice",
        appliesTo: function(profile, dimensions, plan) {
            var p = profile._wrapped || profile;
            var style = p.GrammarIceLayoutStyle || "";
            return !!p.RegionalComposition && !dimensions.multiplayer && p.Name === "grammar_ice" &&
                style !== "ice_tree_maze" && style !== "ice_neck_route" &&
                style !== "ice_cliff_checkpoint" && style !== "ice_cliff_terrace";
        }, author: author,
        driftBudget: {landIntentSolidMaxFraction: 0.20, forestPruneRatioMax: 0.55}
    });
})(MapGen.Intent);
