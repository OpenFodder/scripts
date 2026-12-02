var MapGen = MapGen || {};
MapGen.Layout = MapGen.Layout || {};

// Small, complete architectural stamps, planned before cover and committed
// before actors. Ice rails/corners/caps are verified in Amiga mapm11/15/16.
// The original 364..366 "gate" is solid, so entrances use actual open ground.
MapGen.Layout.SettlementDetails = {
    DesertFence: function(bounds) {
        var cells = [], left = bounds.minX, right = bounds.maxX;
        var top = bounds.minY, bottom = bounds.maxY;
        var leftCorner = [302, 322, 342], rightCorner = [259, 279, 299];
        for(var row = 0; row < leftCorner.length; ++row) {
            for(var x = left; x <= right; ++x) {
                var phase = x === right - 1 ? 2 : (x - left) % 3;
                var tile = x === left ? leftCorner[row] : x === right ? rightCorner[row] :
                    240 + row * 20 + phase;
                cells.push({x:x, y:top + row, tile:tile});
            }
        }
        // The road-facing side stays open for the building approach.
        for(var y = top + leftCorner.length; y <= bottom; ++y) {
            var rail = (y - top) % 2 ? 301 : 321;
            cells.push({x:left, y:y, tile:rail}, {x:right, y:y, tile:rail});
        }
        return cells;
    },

    Fence: function(r, doorX, side, openFront) {
        var cells = {}, left = r.minX, right = r.maxX, top = r.minY, bottom = r.maxY;
        function put(x,y,tile) { cells[x+","+y] = {x:x,y:y,tile:tile}; }
        for(var x = left+1; x < right; ++x) { put(x,top,304); put(x,bottom,304); }
        for(var y = top+1; y < bottom; ++y) { put(left,y,324); put(right,y,324); }
        put(left,top,325); put(right,top,326); put(left,bottom,345); put(right,bottom,346);
        var gate = openFront ? left+2 : Math.max(left+2, Math.min(right-5,doorX-1));
        var gateEnd = openFront ? right-2 : gate+3;
        for(var gx = gate; gx <= gateEnd; ++gx) delete cells[gx+","+bottom];
        put(gate-1,bottom,306); put(gateEnd+1,bottom,305);
        if(side) {
            var sx = side < 0 ? left : right, sy = top+2;
            for(var gy = sy; gy < bottom-2; ++gy) delete cells[sx+","+gy];
            // Side openings turn outward into authored horizontal end caps.
            put(sx,sy-1,side < 0 ? 346 : 345);
            put(sx+side,sy-1,side < 0 ? 305 : 306);
            put(sx,bottom-2,side < 0 ? 326 : 325);
            put(sx+side,bottom-2,side < 0 ? 305 : 306);
        }
        var out = [];
        for(var key in cells) if(cells.hasOwnProperty(key)) out.push(cells[key]);
        return out;
    },

    FindFence: function(c, geometry, site) {
        var desert = c.Profile.Name === "desert_patrol";
        var r = site.rect, doorX = site.accessPoint ? site.accessPoint.x : r.minX+1;
        var desertOrder = desert ? MapGen.Random.HashTile(c.Seed, 0, 0, 83173) % 4 : 0;
        var broadYards = !desert && c.Profile.IceDistrictSettlements &&
            c.Width * c.Height >= 3700 && r.maxX - r.minX <= 4 && r.maxY - r.minY <= 5 ? 6 : 0;
        var variants = desert ? 4 : 12 + broadYards;
        for(var variant = 0; variant < variants; ++variant) {
            var wide = variant < broadYards;
            var recipe = wide ? variant : variant - broadYards;
            var side = [0,-1,1][recipe%3], pad = recipe%6 < 3 ? 3 : 2, open = recipe >= 6;
            var bounds = {minX:r.minX-pad,maxX:r.maxX+pad,minY:r.minY-3,maxY:r.maxY+(open ? 2 : 4)};
            if(wide) {
                var widerLeft = MapGen.Random.HashTile(c.Seed, r.minX, r.minY, 20213) % 2 === 0;
                var extension = recipe < 3 ? 4 : 2;
                bounds.minX -= widerLeft ? extension : 1;
                bounds.maxX += widerLeft ? 1 : extension;
                bounds.minY -= recipe < 3 ? 1 : 0;
                bounds.maxY += 1;
            }
            if(desert) {
                var yardVariant = (variant + desertOrder) % 4;
                var inset = 2 + yardVariant % 2;
                bounds = {minX:r.minX - inset, maxX:r.maxX + inset,
                    minY:r.minY - 4 - Math.floor(yardVariant / 2), maxY:r.maxY + 1 + yardVariant % 2};
            }
            // A compound must contain its building. If an enclosing fence
            // cannot fit, leave the site open instead of inventing a side yard.
            var cells = desert ? this.DesertFence(bounds) : this.Fence(bounds,doorX,side,open);
            if(this.DetailFits(c, geometry, cells, site.accessPath || [], r))
                return cells;
        }
        return null;
    },

    DetailFits: function(c, geometry, cells, path, rect) {
        var R = MapGen.Layout.Reservations, E = MapGen.Intent, get = MapGen.Layers.Get;
        var desert = c.Profile.Name === "desert_patrol";
        for(var i = 0; i < cells.length; ++i) {
            var p = cells[i];
            if(p.x < 3 || p.y < 3 || p.x >= c.Width-3 || p.y >= c.Height-3) return false;
            if(desert && get(c.Layers.landmarkTiles,p.x,p.y,-1) >= 0) return false;
            for(var dy = -1; dy <= 1; ++dy) for(var dx = -1; dx <= 1; ++dx) {
                var x = p.x+dx, y = p.y+dy, flags = R.At(c,x,y), cell = y*c.Width+x, m = c.IntentMap;
                // District lanes may run next to the fence without crossing it.
                var routeFlag = !c.Profile.IceDistrictSettlements || dx === 0 && dy === 0 ? R.ROUTE : 0;
                if(geometry.water[y][x] || geometry.cliff[y][x] || flags & (R.FLOOR | routeFlag | R.DETAIL) ||
                    get(c.Layers.crossing,x,y,0) || get(c.Layers.causeway,x,y,0) ||
                    !c.Profile.SceneForests && get(c.Layers.blocked,x,y,0) ||
                    MapGen.Integration.IsStructureOccupiedTile(get(c.Layers.occupied,x,y,0)) ||
                    m && (m.claim[cell] & (E.Claim.SPAWN_SAFE | E.Claim.OBJECTIVE | E.Claim.STRUCT_WALL) ||
                        dx === 0 && dy === 0 && m.movement[cell] & (E.Movement.ROUTE_PRIMARY | E.Movement.ROUTE_SECONDARY))) {
                    return false;
                }
            }
            // Keep the proposed doorway route and its front court intact.
            if(rect && p.x >= rect.minX-1 && p.x <= rect.maxX+1 &&
                p.y >= rect.maxY && p.y <= rect.maxY+3) return false;
            for(var a = 0; a < path.length; ++a)
                if(Math.abs(p.x-path[a].x) <= 1 && Math.abs(p.y-path[a].y) <= 1) return false;
            if(MapGen.Integration.StructureCoverProtectedPointNearby(c,p.x,p.y,2)) return false;
        }
        return true;
    },

    ReserveDetail: function(c, cells) {
        var R = MapGen.Layout.Reservations;
        for(var i = 0; i < cells.length; ++i) {
            var p = cells[i];
            R.Rect(c,{minX:p.x-1,minY:p.y-1,maxX:p.x+1,maxY:p.y+1},R.CLEAR | R.DRY);
            R.Rect(c,{minX:p.x,minY:p.y,maxX:p.x,maxY:p.y},R.DETAIL);
        }
    },

    FindIceEntranceRails: function(c, geometry, path, entries) {
        // The campaign uses capped horizontal runs to frame a snow lane.
        for(var i = 0; i + 3 < Math.min(path.length, 13); ++i) {
            var a = path[i], b = path[i+3];
            if(a.y !== b.y || Math.abs(a.x-b.x) !== 3)
                continue;
            var left = Math.min(a.x,b.x);
            for(var offset = 2; offset <= 3; ++offset) {
                var cells = [];
                for(var side = -1; side <= 1; side += 2)
                    for(var x = 0; x < 4; ++x)
                        cells.push({x:left+x,y:a.y+side*offset,tile:x === 0 ? 305 : x === 3 ? 306 : 304});
                // Live placement owns the clear ground immediately around a
                // building. Look for another lane segment if a rail enters it.
                var inApron = cells.some(function(cell) {
                    return entries.some(function(entry) {
                        var r = entry.candidate.clearance;
                        return cell.x >= r.minX && cell.x <= r.maxX &&
                            cell.y >= r.minY && cell.y <= r.maxY;
                    });
                });
                if(!inApron && this.DetailFits(c, geometry, cells, path))
                    return cells;
            }
        }
        return null;
    },

    IceSceneryFrontage: function(c, geometry, rect, setting) {
        var atlas = setting === "shore" ? geometry.waterSAT : geometry.cliffArtSAT || geometry.cliffSAT;
        var sum = MapGen.Integration.StructureSATSum;
        var options = [];
        for(var dy = -12; dy <= 12; ++dy) for(var dx = -12; dx <= 12; ++dx) {
            var distance = dx * dx + dy * dy;
            if(distance < 36 || distance > 169) continue;
            var x = rect.minX + dx, y = rect.minY + dy;
            if(x < 3 || y < 3 || x + 3 >= c.Width - 3 || y + 2 >= c.Height - 3)
                continue;
            if(sum(geometry.waterSAT,c.Width,c.Height,x-1,y-1,x+4,y+3) ||
                sum(geometry.cliffSAT,c.Width,c.Height,x-1,y-1,x+4,y+3))
                continue;
            var near = sum(atlas,c.Width,c.Height,x-5,y-5,x+8,y+7);
            if(!near) continue;
            options.push({x:x,y:y,setting:setting,score:Math.min(near,18) * 8 - distance * 0.5,
                order:MapGen.Random.HashTile(c.Seed,x,y,20241)});
        }
        options.sort(function(a,b) { return b.score - a.score || a.order - b.order; });
        return options;
    },

    FindIceSceneryHut: function(c, geometry, site, ordinal, setting) {
        var R = MapGen.Layout.Reservations, r = site.rect;
        var hash = MapGen.Random.HashTile(c.Seed, site.settlementLot.id, ordinal, 20231);
        var direction = hash & 1 ? 1 : -1;
        var offsets = [[7,0], [8,-5], [8,5], [11,2], [0,-7], [4,-8],
            [-7,0], [-8,-5], [-8,5], [-11,2], [0,-11]];
        // These closed huts occur without door sprites in Amiga maps 15,
        // 32 and 33. Keep the full piece, including its different wall tiles.
        var walls = [[260,248,262,263], [260,248,262,244], [260,248,240,263]];
        var rows = [[-1,241,242,243], walls[(hash >>> 8) % walls.length], [280,281,282,283]];
        var positions = setting ? this.IceSceneryFrontage(c, geometry, r, setting) : [];
        for(var i = 0; i < offsets.length; ++i) {
            var offset = offsets[(i + (hash >>> 4) % offsets.length) % offsets.length];
            positions.push({x:r.minX + offset[0] * direction,y:r.minY + offset[1]});
        }
        for(var p = 0; p < positions.length; ++p) {
            var position = positions[p], cells = [];
            for(var y = 0; y < rows.length; ++y)
                for(var x = 0; x < rows[y].length; ++x)
                    if(rows[y][x] >= 0)
                        cells.push({x:position.x+x,y:position.y+y,tile:rows[y][x]});
            if(cells.some(function(cell) { return R.At(c, cell.x, cell.y) & R.CLEAR; }))
                continue;
            if(this.DetailFits(c, geometry, cells, site.accessPath))
                return {cells:cells,setting:position.setting};
        }
        return null;
    },

    PlanIceScenery: function(c, geometry, entries, stamps) {
        var dense = c.Profile.IceDistrictSettlements;
        var roll = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 20237);
        var village = dense && c.Profile.VisualComposition !== "branching_woods" && (roll >>> 8) % 3 === 0;
        var setting = c.Profile.VisualComposition === "coastal_shelf" ? "shore" :
            c.Profile.RegionalIceCliff ? "cliff" : null;
        var remaining = village ? 5 + roll % 3 : dense ? 2 + roll % 3 :
            setting === "shore" ? 2 + roll % 2 : setting === "cliff" ? 1 + roll % 2 : roll % 3;
        var limitPerCamp = village ? 3 : dense || setting === "shore" ? 2 : 1;
        var camps = {};
        // For a village, take a second pass around the same sites. Existing
        // stamp reservations keep neighboring huts from overlapping.
        var attempts = entries.length * (village ? 2 : 1);
        for(var i = 0; i < attempts && remaining > 0; ++i) {
            var site = entries[i % entries.length].candidate, lot = site.settlementLot;
            if(!lot || (camps[lot.camp] || 0) >= limitPerCamp)
                continue;
            var hut = this.FindIceSceneryHut(c, geometry, site, remaining, setting);
            if(!hut) continue;
            this.ReserveDetail(c, hut.cells);
            stamps.push({kind:"scenery_hut",lot:lot.id,cells:hut.cells,setting:hut.setting,committed:false});
            camps[lot.camp] = (camps[lot.camp] || 0) + 1;
            --remaining;
        }
    },

    Plan: function(c, geometry) {
        c.SettlementDetails = null;
        if(c.Profile.Name !== "desert_patrol" &&
            (!c.SettlementPlan || c.Profile.TerrainType !== Terrain.Types.Ice)) return;
        var stamps = [], entries = c.GameplayPlan.entries, fencedCamps = {};
        for(var i = 0; i < entries.length; ++i) {
            var site = entries[i].candidate;
            if(site.fenceCells) {
                stamps.push({kind:"fenced_yard",lot:site.settlementLot && site.settlementLot.id,
                    cells:site.fenceCells,committed:false});
                if(site.settlementLot) fencedCamps[site.settlementLot.camp] = true;
            }
        }
        if(c.MissionLayout && c.MissionLayout.campSpacing) {
            for(var j = 0; j < entries.length; ++j) {
                var candidate = entries[j].candidate, lot = candidate.settlementLot;
                if(!lot || fencedCamps[lot.camp]) continue;
                var rails = this.FindIceEntranceRails(c, geometry, candidate.accessPath, entries);
                var lanes = c.SettlementPlan.camps[lot.camp].lanes;
                for(var lane = 0; !rails && lane < lanes.length; ++lane)
                    rails = this.FindIceEntranceRails(c, geometry, lanes[lane], entries);
                if(!rails) continue;
                this.ReserveDetail(c, rails);
                stamps.push({kind:"entrance_rails",lot:lot.id,cells:rails,committed:false});
                fencedCamps[lot.camp] = true;
            }
        }
        if(c.Profile.Name === "grammar_ice" && c.Profile.VisualComposition)
            this.PlanIceScenery(c, geometry, entries, stamps);
        c.SettlementDetails = {stamps:stamps,tiles:0};
    },

    Commit: function(c) {
        var details = c.SettlementDetails;
        if(!details) return;
        var ice = c.Profile.TerrainType === Terrain.Types.Ice, S = MapGen.Terrain.SurfaceDetail;
        var desert = c.Profile.Name === "desert_patrol";
        var ground = ice ? S.IceGround : S.Ground, get = MapGen.Layers.Get, E = MapGen.Intent;
        if(desert)
            ground = [0, 1, 2, 3, 4, 19, 21, 22, 55, 95, 96, 115, 116, 135, 136, 137, 151, 152, 155, 171, 172];
        for(var i = 0; i < details.stamps.length; ++i) {
            var stamp = details.stamps[i], fits = true;
            if(stamp.committed) continue;
            for(var j = 0; j < stamp.cells.length; ++j) {
                var p = stamp.cells[j];
                var occupied = get(c.Layers.occupied,p.x,p.y,0);
                if(ground.indexOf(c.Map.TileGet(p.x,p.y) & 511) < 0 ||
                    occupied !== "settlement_detail_plan" &&
                        !(desert && occupied === "live_structure_clearance") &&
                        MapGen.Integration.IsStructureOccupiedTile(occupied)) {
                    stamp.rejected = {tile:c.Map.TileGet(p.x,p.y),occupied:occupied};
                    fits = false; break;
                }
            }
            if(!fits) continue;
            stamp.committed = true;
            details.tiles += stamp.cells.length;
            for(var k = 0; k < stamp.cells.length; ++k) {
                var p = stamp.cells[k], cell = p.y*c.Width+p.x;
                c.Map.TileSet(p.x,p.y,p.tile);
                c.RenderedMap.Tiles[p.x][p.y] = p.tile;
                c.Layers.occupied[p.x][p.y] = "settlement_detail";
                c.Layers.owner[p.x][p.y] = MapGen.Layers.Owner.STRUCTURE;
                if(c.IntentMap) {
                    c.IntentMap.terrain[cell] = E.Terrain.LAND;
                    c.IntentMap.movement[cell] = E.Movement.BLOCKED;
                    c.IntentMap.claim[cell] = E.Claim.STRUCT_WALL | E.Claim.RESERVED;
                    c.IntentMap.owner[cell] = E.Owner.STRUCTURE;
                }
            }
        }
    },

    Repaint: function(c) {
        var stamps = c.SettlementDetails ? c.SettlementDetails.stamps : [];
        for(var i = 0; i < stamps.length; ++i) if(stamps[i].committed)
            for(var j = 0; j < stamps[i].cells.length; ++j) {
                var p = stamps[i].cells[j];
                c.RenderedMap.Tiles[p.x][p.y] = p.tile;
            }
    }
};
