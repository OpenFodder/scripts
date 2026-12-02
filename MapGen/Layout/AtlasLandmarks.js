var MapGen = MapGen || {};
MapGen.Layout = MapGen.Layout || {};

MapGen.Layout.AtlasLandmarks = {
    Fit: function(c, width, height, solid, atlasTiles, scoreSite, footprint, northEdge) {
        var reservations = MapGen.Layout.Reservations;
        var layers = c.Layers;
        var get = MapGen.Layers.Get;
        var best = null;
        var bestScore = -Infinity;
        var start = c.Anchors.start;
        var objective = c.Anchors.objective || start;
        var pads = footprint ? MapGen.Layout.Skeleton.AnchorChain(c) : [];
        var firstY = northEdge ? 0 : 3;
        var lastY = c.Height - height - 3;
        if(northEdge)
            lastY = Math.min(lastY, 0);
        for(var y = firstY; y <= lastY; y += 2) {
            for(var x = 3; x + width <= c.Width - 3; x += 2) {
                var viable = true;
                for(var py = y; viable && py < y + height; ++py) {
                    for(var px = x; px < x + width; ++px) {
                        var cell = footprint ? footprint[py - y][px - x] : solid ? 2 : 1;
                        if(!cell)
                            continue;
                        var flags = reservations.At(c, px, py);
                        if(reservations.IsWater(c, px, py) || reservations.IsHardTerrain(c, px, py) ||
                            get(layers.occupied, px, py, 0) || get(layers.outcrop, px, py, 0) ||
                            get(atlasTiles, px, py, -1) >= 0 ||
                            (flags & (reservations.FLOOR | reservations.DETAIL)) ||
                            (cell === 2 && ((flags & (reservations.CLEAR | reservations.BUFFER)) ||
                                get(layers.path, px, py, 0) || get(layers.keepClear, px, py, 0) ||
                                pads.some(function(pad) {
                                    return Math.abs(px - pad.x) <= 3 && Math.abs(py - pad.y) <= 3;
                                })))) {
                            viable = false;
                            break;
                        }
                    }
                }
                if(!viable)
                    continue;
                var cx = x + width / 2, cy = y + height / 2;
                var noise = MapGen.Random.HashTile(c.Seed, x, y, 82393) / 4294967296;
                var alignment = Math.abs(cx - (start.x + objective.x) / 2) +
                    Math.abs(cy - (start.y + objective.y) / 2);
                var score = noise * 8 - alignment * (solid ? 0.12 : 0.65);
                if(scoreSite)
                    score += scoreSite(x, y, width, height);
                if(score > bestScore) {
                    bestScore = score;
                    best = {x:x, y:y, width:width, height:height};
                }
            }
        }
        return best;
    },

    Ridge: function(c, tiles, family) {
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 4831);
        var span = family.middle.length;
        var width = 2 + span * (2 + hash % 4);
        var rect = this.Fit(c, width, family.height, true) ||
            this.Fit(c, 2 + 2 * span, family.height, true);
        if(!rect)
            return null;
        var owner = MapGen.Layers.Owner.CLIFF;
        for(var row = 0; row < rect.height; ++row) {
            for(var col = 0; col < rect.width; ++col) {
                var x = rect.x + col, y = rect.y + row;
                var top = col === 0 ? family.left : col === rect.width - 1 ? family.right :
                    family.middle[(col - 1) % span];
                tiles[x][y] = top + 20 * row;
                c.Layers.blocked[x][y] = 1;
                MapGen.Layers.ClaimCell(c.Layers.owner, x, y, owner);
            }
        }
        return rect;
    },

    DesertEscarpment: function(c, tiles) {
        var start = c.Anchors.start, end = c.Anchors.objective;
        if(!start || !end || c.Width < 18 || c.Height < 20)
            return false;
        var r = MapGen.Layout.Reservations;
        var layers = c.Layers;
        var anchors = [start, end, c.Anchors.support].filter(Boolean);
        var gate = Math.max(5, Math.min(c.Width - 6, Math.round((start.x + end.x) / 2)));
        var target = Math.floor((start.y + end.y) / 2 - 2);
        var shape = [];
        var relief = MapGen.Terrain.Cover.ValueNoise(c, gate, 0, 12, 82733);
        for(var x = 0; x < c.Width; ++x) {
            var flat = Math.min(1, Math.max(0, (Math.abs(gate - x) - 3) / 7));
            var noise = MapGen.Terrain.Cover.ValueNoise(c, x, 0, 12, 82733);
            shape.push(Math.round((noise - relief) * flat * 7));
        }
        var best = null;
        for(var y = 3; y + 7 < c.Height; ++y) {
            var fits = true;
            for(var col = 0; col < c.Width; ++col) {
                var crest = y + shape[col];
                if(crest < 2 || crest + 6 >= c.Height || anchors.some(function(anchor) {
                    return Math.abs(anchor.x - col) <= 3 &&
                        anchor.y >= crest - 3 && anchor.y <= crest + 8;
                })) {
                    fits = false;
                    break;
                }
                for(var dy = 0; dy < 6; ++dy) {
                    if(r.IsWater(c, col, crest + dy) || r.IsHardTerrain(c, col, crest + dy)) {
                        fits = false;
                        break;
                    }
                }
                if(!fits)
                    break;
            }
            if(!fits)
                continue;
            var score = Math.abs(y - target);
            if(!best || score < best.score)
                best = {y:y, score:score};
        }
        if(!best)
            return false;
        var staircase = [[88, 89, 90], [108, 109, 110], [128, 129, 130], [148, 149, 150],
            [168, 169, 170], [0, 0, 0]];
        var solid = MapGen.Layers.Owner.CLIFF;
        for(var px = 0; px < c.Width; ++px) {
            var top = best.y + shape[px];
            var strip = px > 0 && shape[px] < shape[px - 1] ? [85, 105, 125, 145, 188, 207] :
                px + 1 < c.Width && shape[px] < shape[px + 1] ? [84, 104, 124, 144, 186, 206] :
                [80, 100, 120, 140, 160, 229].map(function(id, level) {
                    return level === 5 ? [229, 230, 231, 228][px % 4] : id + px % 4;
                });
            var steps = Math.abs(gate - px) <= 1;
            for(var row = 0; row < 6; ++row) {
                var open = steps && (px === gate || row === 0 || row >= 4);
                var ty = top + row;
                tiles[px][ty] = steps ? staircase[row][px - gate + 1] : strip[row];
                layers.blocked[px][ty] = open ? 0 : 1;
                if(!open)
                    MapGen.Layers.ClaimCell(layers.owner, px, ty, solid);
            }
        }
        r.Rect(c, {minX:gate, maxX:gate, minY:best.y - 2, maxY:best.y + 7}, r.CLEAR | r.DRY);
        r.Apply(c);
        var lo = Math.min.apply(null, shape), hi = Math.max.apply(null, shape);
        c.AtlasLandmark = {kind:"desert_escarpment",
            bounds:{x:0, y:best.y + lo, width:c.Width, height:hi - lo + 6},
            staircase:{x:gate, y:best.y}, crestRows:shape.map(function(dy) { return best.y + dy; })};
        return true;
    },

    DesertRoad: function(c, tiles, straightOnly) {
        if(c.Width < 20 || c.Height < 16)
            return false;
        var r = MapGen.Layout.Reservations;
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 93523);
        var style = hash % 6;
        if(!straightOnly && style === 1 && this.DesertRoadJunction(c, tiles, hash))
            return true;
        if(!straightOnly && style === 5 && this.DesertStreet(c, tiles, hash))
            return true;
        if(!straightOnly && style === 0) {
            var targetX = Math.floor(c.Width * (0.18 + ((hash >>> 8) % 63) / 100));
            var column = null, closest = Infinity;
            for(var vx = 3; vx + 3 < c.Width - 2; ++vx) {
                var open = true;
                for(var rowY = 0; rowY < c.Height && open; ++rowY) {
                    for(var lane = 0; lane < 3; ++lane) {
                        if(r.IsWater(c, vx + lane, rowY) || r.IsHardTerrain(c, vx + lane, rowY)) {
                            open = false;
                            break;
                        }
                    }
                }
                if(open && Math.abs(vx - targetX) < closest) {
                    column = vx;
                    closest = Math.abs(vx - targetX);
                }
            }
            if(column !== null) {
                this.PaintDesertRoadColumn(c, tiles, column, 0, c.Height);
                r.Apply(c);
                c.AtlasLandmark = {kind:"desert_road", axis:"vertical", top:0, turn:null,
                    bounds:{x:column, y:0, width:3, height:c.Height}};
                return true;
            }
        }
        var turn = !straightOnly && style >= 3;
        var depth = turn ? 3 : 4;
        var target = Math.floor(c.Height * (0.22 + ((hash >>> 5) % 50) / 100));
        var left = Math.floor(c.Width * (0.28 + ((hash >>> 12) % 30) / 100));
        var top = null, score = Infinity;
        for(var y = 5; y + depth < c.Height - 2; ++y) {
            var dry = true;
            for(var py = turn ? 0 : y; py < y + depth && dry; ++py) {
                var x0 = turn ? left : 0;
                var x1 = turn && py < y ? left + 3 : c.Width;
                for(var x = x0; x < x1; ++x) {
                    if(r.IsWater(c, x, py) || r.IsHardTerrain(c, x, py)) {
                        dry = false;
                        break;
                    }
                }
            }
            if(dry && Math.abs(y - target) < score) {
                top = y;
                score = Math.abs(y - target);
            }
        }
        if(top === null)
            return turn && this.DesertRoad(c, tiles, true);
        if(turn)
            this.PaintDesertRoadColumn(c, tiles, left, 0, top);
        for(var hx = turn ? left : 0; hx < c.Width; ++hx) {
            for(var row = 0; row < depth; ++row)
                tiles[hx][top + row] = row === 0 ? 369 : row === depth - 1 ? 389 :
                    turn && (hx - left) % 2 === 0 ? 245 : 341;
        }
        if(turn) {
            var corner = [[366, 341, 390], [366, 341, 245], [380, 389, 389]];
            for(var cy = 0; cy < 3; ++cy)
                for(var cx = 0; cx < 3; ++cx)
                    tiles[left + cx][top + cy] = corner[cy][cx];
        }
        r.Rect(c, {minX:turn ? left : 0, maxX:c.Width - 1, minY:top, maxY:top + depth - 1}, r.CLEAR | r.DRY);
        r.Apply(c);
        c.AtlasLandmark = {kind:"desert_road", top:top, turn:turn ? {x:left, y:top} : null,
            bounds:{x:turn ? left : 0, y:turn ? 0 : top, width:turn ? c.Width - left : c.Width,
                height:turn ? top + depth : depth}};
        return true;
    },

    DesertRoadFrontage: function(c, point) {
        var road = c.AtlasLandmark;
        if(!road || road.kind !== "desert_road")
            return 0;
        var arms = road.arms || [road.bounds];
        if(road.turn && !road.arms)
            arms = [{x:road.turn.x, y:0, width:3, height:road.top},
                {x:road.turn.x, y:road.top, width:c.Width - road.turn.x, height:3}];
        var score = 0;
        for(var i = 0; i < arms.length; ++i) {
            var arm = arms[i];
            var dx = Math.max(0, arm.x - point.x, point.x - (arm.x + arm.width - 1));
            var dy = Math.max(0, arm.y - point.y, point.y - (arm.y + arm.height - 1));
            var offset = Math.abs(dx + dy - 7);
            var entranceFacesRoad = dy > 0 && point.y < arm.y;
            score = Math.max(score, (entranceFacesRoad ? 680 : 480) - 115 * offset);
        }
        return score;
    },

    DesertCompound: function(c, tiles, openFront) {
        if(c.Width < 38 || c.Height < 32)
            return false;
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 87143);
        var width = Math.min(c.Width - 8, 31 + hash % 8);
        var height = Math.min(c.Height - 8, 23 + (hash >>> 8) % 8);
        var gated = !openFront && height >= 25 && (hash >>> 22) % 2 === 0;
        var linked = !openFront && (hash >>> 7) % 3 !== 0;
        var approachX = Math.floor(width * (0.34 + ((hash >>> 16) % 22) / 100));
        var gateWidth = 7 + (hash >>> 27) % 4;
        var gateX = Math.floor((width - gateWidth) / 2) + ((hash >>> 12) % 5) - 2;
        var leftRoad = 2, rightRoad = width - 7;
        var top = 4;
        var lastRoadRow = height - (gated ? 5 : 2);
        var ends = [lastRoadRow - (hash >>> 15) % 3, lastRoadRow - (hash >>> 19) % 3];
        var rows = [], footprints = [];
        for(var y = 0; y < height; ++y) {
            rows.push([]);
            footprints.push([]);
            for(var x = 0; x < width; ++x) {
                rows[y].push(-1);
                footprints[y].push(0);
            }
        }
        var fence = MapGen.Layout.SettlementDetails.DesertFence(
            {minX:0, minY:0, maxX:width - 1, maxY:height - (gated ? 4 : 1)});
        if(linked) {
            fence = fence.filter(function(cell) {
                return cell.y >= 3 || cell.x < approachX - 2 || cell.x > approachX + 5;
            });
            var gateLeft = [256, 276, 292], gateRight = [300, 320, 340];
            for(var fi = 0; fi < fence.length; ++fi) {
                var rail = fence[fi];
                if(rail.y >= 3)
                    continue;
                if(rail.x === approachX - 3)
                    rail.tile = 242 + rail.y * 20;
                if(rail.x > approachX + 5 && rail.x < width - 1) {
                    var railPhase = rail.x === width - 2 ? 2 : (rail.x - approachX - 5) % 3;
                    rail.tile = 240 + rail.y * 20 + railPhase;
                }
            }
            for(var gy = 0; gy < 3; ++gy) {
                fence.push({x:approachX - 2, y:gy, tile:gateLeft[gy]},
                    {x:approachX + 5, y:gy, tile:gateRight[gy]});
            }
        }
        if(gated) {
            var lowerLeft = [300, 320, 340], lowerRight = [256, 276, 292];
            for(var south = 0; south < 3; ++south) {
                for(var fx = 0; fx < width; ++fx) {
                    if(fx >= gateX && fx < gateX + gateWidth)
                        continue;
                    var capLeft = fx === 0 || fx === gateX + gateWidth;
                    var capRight = fx === width - 1 || fx === gateX - 1;
                    var phase = fx === width - 2 || fx === gateX - 2 ? 2 : fx % 3;
                    fence.push({x:fx, y:height - 3 + south, tile:capLeft ? lowerLeft[south] :
                        capRight ? lowerRight[south] : 240 + 20 * south + phase});
                }
            }
        }
        var solid = [240, 241, 242, 256, 259, 260, 261, 262, 276, 279, 299, 300, 301, 302,
            320, 321, 322, 342];
        for(var f = 0; f < fence.length; ++f) {
            var cell = fence[f];
            rows[cell.y][cell.x] = cell.tile;
            footprints[cell.y][cell.x] = solid.indexOf(cell.tile) >= 0 ? 2 : 1;
        }
        var pavement = [{x:leftRoad, y:top, width:rightRoad - leftRoad + 5, height:5}];
        var leftCorner = [[360, 369, 369, 369, 369], [366, 341, 341, 341, 341],
            [366, 341, 341, 341, 341], [366, 341, 244, 341, 341], [366, 341, 341, 341, 370]];
        var rightCorner = [[369, 369, 369, 369, 361], [341, 341, 341, 341, 367],
            [341, 341, 341, 341, 367], [341, 341, 244, 341, 367], [371, 341, 341, 341, 367]];
        for(var row = 0; row < 5; ++row) {
            for(var col = leftRoad; col < rightRoad + 5; ++col) {
                rows[top + row][col] = col < leftRoad + 5 ? leftCorner[row][col - leftRoad] :
                    col >= rightRoad ? rightCorner[row][col - rightRoad] : row === 0 ? 369 :
                    row === 4 ? 389 : row === 2 && (col - leftRoad) % 3 === 0 ? 245 : 341;
                footprints[top + row][col] = 1;
            }
        }
        if(linked) {
            var entry = [366, 341, 341, 367], junction = [391, 341, 341, 390];
            for(var ey = 0; ey <= top; ++ey) {
                for(var ex = 0; ex < entry.length; ++ex) {
                    rows[ey][approachX + ex] = ey === top ? junction[ex] : entry[ex];
                    footprints[ey][approachX + ex] = 1;
                }
            }
        }
        var cap = [380, 389, 389, 389, 381];
        for(var arm = 0; arm < 2; ++arm) {
            var start = arm ? rightRoad : leftRoad;
            var end = ends[arm];
            pavement.push({x:start, y:top + 5, width:5, height:end - top - 4});
            for(var yy = top + 5; yy <= end; ++yy) {
                var dash = yy < end - 1 && (yy - top - 3) % 3 === 0;
                var strip = yy === end ? cap : [366, 341, dash ? 244 : 341, 341, 367];
                for(var xx = 0; xx < 5; ++xx) {
                    rows[yy][start + xx] = strip[xx];
                    footprints[yy][start + xx] = 1;
                }
            }
        }
        var pad = null;
        if(width >= 32 && height >= 24 && (hash >>> 23) % 3 !== 0) {
            var padArt = [[91, 92, 93, 94], [111, 112, 113, 114], [131, 132, 133, 134]];
            pad = {x:Math.floor(width / 2) - 2, y:Math.floor(height * 0.66) - 1,
                width:padArt[0].length, height:padArt.length};
            for(var py = 0; py < pad.height; ++py) {
                for(var px = 0; px < pad.width; ++px) {
                    rows[pad.y + py][pad.x + px] = padArt[py][px];
                    footprints[pad.y + py][pad.x + px] = 1;
                }
            }
        }
        var self = this;
        var fitApproach = linked ? function(x, y) {
            return self.DryFootprintFits(c, {x:x + approachX, y:0, width:4, height:y}) ? 0 : -Infinity;
        } : null;
        var rect = this.Fit(c, width, height, false, tiles, fitApproach, footprints);
        if(!rect)
            return (gated || linked) && this.DesertCompound(c, tiles, true);
        this.PaintAtlasPiece(c, tiles, rect, rows, solid, true);
        var court = {x:rect.x + leftRoad + 5, y:rect.y + top + 5,
            width:rightRoad - leftRoad - 5, height:height - top - 5 - (gated ? 3 : 0)};
        var arms = pavement.map(function(section) { return {x:rect.x + section.x, y:rect.y + section.y,
            width:section.width, height:section.height}; });
        var approach = null;
        if(linked) {
            approach = {x:rect.x + approachX, y:0, width:4, height:rect.y + top};
            arms.push(approach);
            var left = approach.x;
            for(var ny = 0; ny < rect.y; ++ny) {
                for(var nx = 0; nx < entry.length; ++nx)
                    tiles[left + nx][ny] = entry[nx];
            }
            var reservations = MapGen.Layout.Reservations;
            reservations.Rect(c, {minX:left, maxX:left + 3, minY:0, maxY:rect.y - 1},
                reservations.CLEAR | reservations.DRY);
        }
        var route = c.Layers.path, avenue = arms[0], avenueY = avenue.y + 2;
        for(var ax = avenue.x + 2; ax < avenue.x + avenue.width - 2; ++ax)
            route[ax][avenueY] = 1;
        for(var leg = 1; leg < 3; ++leg) {
            var lane = arms[leg];
            for(var laneY = avenueY; laneY < lane.y + lane.height - 1; ++laneY)
                route[lane.x + 2][laneY] = 1;
        }
        if(approach)
            for(var spineY = 0; spineY < avenueY; ++spineY)
                route[approach.x + 1][spineY] = 1;
        MapGen.Layout.Reservations.Apply(c);
        c.AtlasLandmark = {kind:"desert_compound", bounds:rect, court:court, arms:arms,
            landingPad:pad && {x:rect.x + pad.x, y:rect.y + pad.y, width:pad.width, height:pad.height},
            approach:approach,
            entrance:gated ? {x:rect.x + gateX, y:rect.y + height - 3, width:gateWidth} : null,
            lotSide:hash % 2 ? 1 : -1};
        return true;
    },

    PaintDesertRoadColumn: function(c, tiles, left, start, end) {
        for(var y = start; y < end; ++y) {
            tiles[left][y] = 366;
            tiles[left + 1][y] = (start === 0 ? end - y : y - start) % 2 ? 244 : 341;
            tiles[left + 2][y] = 367;
        }
        var r = MapGen.Layout.Reservations;
        r.Rect(c, {minX:left, maxX:left + 2, minY:start, maxY:end - 1}, r.CLEAR | r.DRY);
    },

    DesertRoadJunction: function(c, tiles, hash) {
        if(c.Width < 26 || c.Height < 23)
            return false;
        var targetX = c.Width * (0.38 + ((hash >>> 7) % 35) / 100);
        var targetY = c.Height * (0.29 + ((hash >>> 15) % 44) / 100);
        var best = null, bestScore = -Infinity;
        for(var x = 8; x + 6 < c.Width; ++x) {
            var trunk = {x:x,y:0,width:3,height:c.Height};
            if(!this.DryFootprintFits(c, trunk)) continue;
            for(var y = 7; y + 9 < c.Height; ++y) {
                var west = {x:0,y:y,width:x,height:3};
                if(!this.DryFootprintFits(c, west)) continue;
                var score = -Math.abs(x - targetX) - Math.abs(y - targetY) +
                    MapGen.Random.HashTile(c.Seed,x,y,93527) / 4294967296;
                if(score > bestScore) {
                    best = {trunk:trunk,west:west};
                    bestScore = score;
                }
            }
        }
        if(!best) return false;
        var left = best.trunk.x, top = best.west.y;
        this.PaintDesertRoadColumn(c, tiles, left, 0, top);
        this.PaintDesertRoadColumn(c, tiles, left, top+3, c.Height);
        for(var x = 0; x < left; ++x) {
            tiles[x][top] = 369;
            tiles[x][top+1] = (left-x) % 2 ? 245 : 341;
            tiles[x][top+2] = 389;
        }
        // West branch joining the through road, as in the Amiga desert atlas.
        var junction = [[391,341,367], [341,244,367], [371,341,367]];
        for(var row = 0; row < junction.length; ++row)
            for(var col = 0; col < junction[row].length; ++col)
                tiles[left+col][top+row] = junction[row][col];
        var r = MapGen.Layout.Reservations;
        r.Rect(c, {minX:0,maxX:left+2,minY:top,maxY:top+2}, r.CLEAR | r.DRY);
        r.Apply(c);
        c.AtlasLandmark = {kind:"desert_road",axis:"vertical",top:top,turn:null,
            junction:{x:left,y:top},arms:[best.trunk,best.west],
            bounds:{x:0,y:0,width:left+3,height:c.Height}};
        return true;
    },

    DesertStreet: function(c, tiles, hash) {
        if(c.Width < 32 || c.Height < 24)
            return false;
        var left = Math.floor(c.Width * (0.22 + ((hash >>> 5) % 22) / 100));
        var right = left + Math.max(6, Math.floor(c.Width * (0.15 + ((hash >>> 11) % 20) / 100)));
        var top = Math.floor(c.Height * (0.23 + ((hash >>> 17) % 16) / 100));
        var branch = Math.floor(c.Height * (0.56 + ((hash >>> 23) % 28) / 100));
        if((branch - top) % 2 === 0)
            ++branch;
        var north = {x:right, y:0, width:3, height:top};
        var bend = {x:left, y:top, width:right - left + 3, height:3};
        var south = {x:left, y:top + 3, width:3, height:c.Height - top - 3};
        var west = {x:0, y:branch, width:left, height:3};
        var arms = [north, bend, south, west];
        for(var a = 0; a < arms.length; ++a)
            if(!this.DryFootprintFits(c, arms[a])) return false;

        // Mapm27 uses two different corners for the offset carriageway and
        // a third set of tiles to merge the narrow west branch.
        this.PaintDesertRoadColumn(c, tiles, right, 0, top);
        this.PaintDesertRoadColumn(c, tiles, left, top + 3, c.Height);
        var rows = MapGen.Layout.Reservations;
        for(var x = left + 3; x < right; ++x) {
            tiles[x][top] = 369;
            tiles[x][top + 1] = (right - x) % 2 ? 341 : 245;
            tiles[x][top + 2] = 389;
        }
        for(var westX = 0; westX < left; ++westX) {
            tiles[westX][branch] = 369;
            tiles[westX][branch + 1] = (left - westX) % 2 ? 245 : 341;
            tiles[westX][branch + 2] = 389;
        }
        var corners = [
            {x:left, y:top, tiles:[[360, 369, 369], [366, 341, 341], [366, 244, 370]]},
            {x:right, y:top, tiles:[[391, 341, 367], [245, 341, 367], [389, 389, 381]]},
            {x:left, y:branch, tiles:[[391, 341], [341, 244], [371, 341]]}
        ];
        for(var corner = 0; corner < corners.length; ++corner) {
            var piece = corners[corner];
            for(var dy = 0; dy < piece.tiles.length; ++dy)
                for(var dx = 0; dx < piece.tiles[dy].length; ++dx)
                    tiles[piece.x + dx][piece.y + dy] = piece.tiles[dy][dx];
        }
        rows.Rect(c, {minX:left, maxX:right + 2, minY:top, maxY:top + 2}, rows.CLEAR | rows.DRY);
        rows.Rect(c, {minX:0, maxX:left - 1, minY:branch, maxY:branch + 2}, rows.CLEAR | rows.DRY);
        rows.Apply(c);
        c.AtlasLandmark = {kind:"desert_road", axis:"vertical", top:top, turn:{x:left, y:top},
            bounds:{x:0, y:0, width:right + 3, height:c.Height}, arms:arms};
        return true;
    },

    DesertRockFormations: function(c, tiles) {
        // The shallow shelf and deeper knoll use different directional
        // slopes. Keep their cap, face and foot tiles together. A negative
        // entry leaves room for the adjacent sand and its normal detail.
        var shelf = [
            [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 85, 85, 153, 154, -1],
            [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 85, 105, 173, 174, 175],
            [-1, -1, -1, -1, -1, -1, -1, -1, 85, 80, 81, 82, 83, 105, 190, 220, 194, 195],
            [-1, -1, 137, 138, 80, 81, 82, 83, 105, 232, 233, 234, 235, 190, 166, 95, 95, 95],
            [172, 156, 157, 158, 232, 233, 234, 235, 190, 220, 221, 222, 223, 166, 96, 115, 55, 151],
            [116, 176, 177, 223, 220, 221, 222, 223, 166, 96, 95, 96, 95, 96, 115, -1, -1, -1],
            [-1, 116, 96, 95, 96, 95, 96, 95, 96, 115, 152, 155, 55, 151, -1, -1, -1, -1],
            [-1, -1, 152, 155, 155, 55, 55, 155, 151, -1, -1, -1, -1, -1, -1, -1, -1, -1]
        ];
        var knoll = [
            [-1, -1, -1, -1, -1, 85, 82, 83, -1, -1, -1],
            [-1, -1, -1, 85, 82, 105, 103, 208, -1, -1, -1],
            [-1, -1, 85, 105, 125, 125, 123, 104, -1, -1, -1],
            [85, 82, 105, 125, 145, 145, 143, 124, 104, 84, -1],
            [85, 165, 125, 145, 165, 165, 164, 124, 124, 104, -1],
            [209, 185, 145, 165, 145, 145, 184, 144, 144, 124, 83],
            [-1, 189, 123, 145, 165, 204, 184, 164, 164, 144, 187],
            [-1, 209, 185, 204, 188, 226, 189, 184, 184, 187, -1],
            [-1, -1, 126, 227, 127, -1, 209, 229, 230, -1, -1]
        ];
        var spur = [
            [-1, -1, -1, 85, 83, 83, 83, -1, -1],
            [-1, 85, 83, 105, 103, 165, 145, 104, 84],
            [-1, 105, 145, 187, 106, 107, 227, 227, 208],
            [85, 105, 145, 208, 126, 127, -1, -1, -1],
            [105, 141, 165, 104, 84, -1, -1, -1, -1],
            [204, 182, 187, 227, 208, -1, -1, -1, -1],
            [186, 187, 127, -1, -1, -1, -1, -1, -1]
        ];
        var solid = [81, 83, 103, 104, 123, 124, 125, 141, 143, 144, 145, 157, 158, 164, 165,
            173, 182, 184, 185, 186, 187, 190, 194, 204, 226, 232, 233, 234, 235];
        var motifs = [{kind:"shelf", rows:shelf}, {kind:"knoll", rows:knoll}, {kind:"spur", rows:spur}];
        var reservations = MapGen.Layout.Reservations;
        var formations = [];
        var count = c.Width * c.Height >= 2600 ? 3 : 2;
        for(var i = 0; i < count; ++i) {
            var hash = MapGen.Random.HashTile(c.Seed, i, c.Width, 93539);
            var xTarget = c.Width * (i % 2 ? 0.72 : 0.28);
            var yTarget = c.Height * (0.2 + (hash % 61) / 100);
            var scoreSite = function(x, y, w, h) {
                var court = c.AtlasLandmark.court;
                if(court && x < court.x + court.width && court.x < x + w &&
                    y < court.y + court.height && court.y < y + h)
                    return -Infinity;
                for(var index = 0; index < formations.length; ++index) {
                    var other = formations[index].bounds;
                    if(x < other.x + other.width + 2 && other.x < x + w + 2 &&
                        y < other.y + other.height + 2 && other.y < y + h + 2)
                        return -Infinity;
                }
                return -0.45 * (Math.abs(x + w / 2 - xTarget) + Math.abs(y + h / 2 - yTarget));
            };
            for(var attempt = 0; attempt < motifs.length; ++attempt) {
                var motif = motifs[(i + attempt) % motifs.length], rows = motif.rows;
                var footprint = rows.map(function(row) {
                    return row.map(function(tile) {
                        return tile < 0 ? 0 : solid.indexOf(tile) >= 0 ? 2 : 1;
                    });
                });
                var rect = this.Fit(c, rows[0].length, rows.length, true, tiles, scoreSite, footprint);
                if(!rect)
                    continue;
                this.PaintAtlasPiece(c, tiles, rect, rows, solid, true);
                formations.push({kind:motif.kind, bounds:rect, rows:rows});
                break;
            }
        }
        if(formations.length) {
            reservations.Apply(c);
            c.AtlasLandmark.rockFormations = formations;
        }
    },

    DesertRoadsideBunkers: function(c, tiles) {
        var road = c.AtlasLandmark;
        if(road.kind !== "desert_road")
            return;
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 93543);
        if(!road.junction && hash % 4 !== 0)
            return;
        var rows = [[9,10,11], [29,30,31], [49,50,51]];
        var solid = [].concat.apply([], rows), bunkers = [], self = this;
        var r = MapGen.Layout.Reservations;
        var count = c.Width * c.Height >= 1500 ? 1 + (hash & 1) : 1;
        for(var i = 0; i < count; ++i) {
            var wantedX = c.Width * (i ? 0.68 : 0.32);
            var wantedY = c.Height * (0.25 + ((hash >>> (9 + i * 7)) % 51) / 100);
            var fit = this.Fit(c, 3, 3, true, tiles, function(x,y) {
                var frontage = self.DesertRoadFrontage(c,{x:x+1,y:y+1});
                if(frontage < 120 ||
                    !self.DryFootprintFits(c,{x:x-1,y:y-1,width:5,height:5}, r.CLEAR | r.ROUTE))
                    return -Infinity;
                return frontage / 70 - Math.abs(x-wantedX) - Math.abs(y-wantedY);
            });
            if(!fit) continue;
            this.PaintAtlasPiece(c, tiles, fit, rows, solid);
            bunkers.push({kind:"desert_bunker",bounds:fit});
        }
        if(bunkers.length) {
            r.Apply(c);
            road.bunkers = bunkers;
        }
    },

    SnowPitch: function(c, tiles) {
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 7093);
        var width = 16 + 2 * (hash % 3);
        var height = 20 + 2 * ((hash >>> 8) % 4);
        var rect = this.Fit(c, width, height, false) || this.Fit(c, 14, 16, false);
        if(!rect)
            return null;
        var reservations = MapGen.Layout.Reservations;
        var w = rect.width, h = rect.height;
        var left = 3, right = w - 4;
        var top = 3, bottom = h - 4;
        for(var row = 0; row < h; ++row) {
            for(var col = 0; col < w; ++col) {
                var stripe = Math.floor(col / 2) % 2;
                var turf = 240 + stripe;
                if(col >= left && col <= right && (row === top || row === bottom)) {
                    var baseline = row === top ? 242 : 244;
                    turf = col === left ? baseline : col === right ? baseline + 1 :
                        (row === top ? 248 : 250) + stripe;
                } else if(row > top && row < bottom && (col === left || col === right)) {
                    turf = col === left ? 246 : 247;
                }
                if(row === 0 || row === h - 1)
                    turf = row === 0 ? (col === 0 ? 317 : col === w - 1 ? 338 : 389 + stripe) :
                        (col === 0 ? 318 : col === w - 1 ? 319 : 387 + stripe);
                else if(col === 0 || col === w - 1)
                    turf = col === 0 ? 386 : 384;
                tiles[rect.x + col][rect.y + row] = turf;
            }
        }
        var centerX = rect.x + Math.floor(w / 2) - 1;
        var centerY = rect.y + Math.floor(h / 2);
        tiles[centerX][centerY] = 269;
        tiles[centerX + 1][centerY] = 270;
        reservations.Rect(c, {minX:rect.x, minY:rect.y, maxX:rect.x + w - 1,
            maxY:rect.y + h - 1}, reservations.CLEAR | reservations.DRY);
        reservations.Apply(c);
        return rect;
    },

    Chasm: function(c) {
        var seed = c.Seed;
        var hash = MapGen.Random.HashTile(seed, c.Width, c.Height, 8197);
        var horizontal = c.Width > c.Height * 1.3 || (hash & 1) !== 0;
        var length = Math.floor(Math.min(28, (horizontal ? c.Width : c.Height) * 0.55));
        var width = 13 + (hash >>> 2) % 5;
        var rect = this.Fit(c, horizontal ? length : width, horizontal ? width : length, true) ||
            this.Fit(c, horizontal ? 14 : 7, horizontal ? 7 : 14, true);
        if(!rect)
            return null;

        var layers = c.Layers;
        var owner = MapGen.Layers.Owner.CLIFF;
        var along = horizontal ? rect.width : rect.height;
        var across = horizontal ? rect.height : rect.width;
        var chasm = MapGen.Layers.Create(c.Width, c.Height, 0);
        for(var step = 0; step < along; ++step) {
            var bend = MapGen.Terrain.Cover.ValueNoise(c, step, 0, 7, 47373) - 0.5;
            var bank = MapGen.Terrain.Cover.ValueNoise(c, step, 0, 5, 52711) - 0.5;
            var center = (across - 1) * (0.5 + bend * 0.64);
            var cap = Math.min(1, (step + 1) / 5, (along - step) / 5);
            var radius = across * (0.33 + bank * 0.21) * cap;
            for(var span = 0; span < across; ++span) {
                if(Math.abs(span - center) > radius)
                    continue;
                var x = rect.x + (horizontal ? step : span);
                var y = rect.y + (horizontal ? span : step);
                chasm[x][y] = 1;
                layers.blocked[x][y] = 1;
                MapGen.Layers.ClaimCell(layers.owner, x, y, owner);
            }
        }
        layers.chasm = chasm;
        return rect;
    },

    ChasmCrossing: function(c, tiles) {
        var start = c.Anchors.start, objective = c.Anchors.objective;
        if(!start || !objective)
            return false;
        var verticalBridge = Math.abs(start.y - objective.y) >= Math.abs(start.x - objective.x);
        var alongKey = verticalBridge ? "x" : "y";
        var acrossKey = verticalBridge ? "y" : "x";
        var along = verticalBridge ? c.Width : c.Height;
        var across = verticalBridge ? c.Height : c.Width;
        var gap = Math.abs(start[acrossKey] - objective[acrossKey]);
        var width = Math.min(verticalBridge ? 18 : 12, gap - 9, Math.floor(across * 0.29));
        if(width < 5)
            return false;
        var middle = (start[acrossKey] + objective[acrossKey]) / 2;
        var crossing = Math.max(5, Math.min(along - 6, Math.round((start[alongKey] + objective[alongKey]) / 2)));
        var coordinates = function(a, b) { return verticalBridge ? {x:a, y:b} : {x:b, y:a}; };
        var reservations = MapGen.Layout.Reservations, layers = c.Layers, get = MapGen.Layers.Get;
        var banks = null;
        var lower = Math.max(3, Math.min(start[acrossKey], objective[acrossKey]) + 4);
        var upper = Math.min(across - 4, Math.max(start[acrossKey], objective[acrossKey]) - 4);
        for(var attempt = 0; attempt < 7 && !banks; ++attempt) {
            var shift = attempt % 2 ? (attempt + 1) / 2 : -attempt / 2;
            var candidate = [];
            for(var a = 0; a < along; ++a) {
                var noise = MapGen.Terrain.Cover.ValueNoise(c, a, 0, 10, 88189) - 0.5;
                var roughness = MapGen.Terrain.Cover.ValueNoise(c, a, 0, 7, 29033) - 0.5;
                var flat = Math.min(1, Math.max(0, Math.abs(a - crossing) - 4) / 6);
                var half = Math.max(2, Math.min(Math.floor((gap - 8) / 2),
                    Math.floor(width / 2 + roughness * flat * 5)));
                var center = Math.max(lower + half, Math.min(upper - half,
                    Math.round(middle + shift + noise * flat * 8)));
                var bank = {low:center - half, high:center + half};
                if(bank.high > upper)
                    break;
                if(Math.abs(a - crossing) > 4) {
                    candidate.push(bank);
                    continue;
                }
                var dry = true;
                for(var b = bank.low - 2; b <= bank.high + 2; ++b) {
                    var point = coordinates(a, b);
                    if(reservations.IsWater(c, point.x, point.y) ||
                        reservations.IsHardTerrain(c, point.x, point.y) ||
                        get(layers.occupied, point.x, point.y, 0)) {
                        dry = false;
                        break;
                    }
                }
                if(!dry)
                    break;
                candidate.push(bank);
            }
            if(candidate.length === along)
                banks = candidate;
        }
        if(!banks)
            return false;

        var support = c.Anchors.support;
        if(support && support[alongKey] >= 0 && support[alongKey] < banks.length) {
            var supportBank = banks[support[alongKey]];
            if(support[acrossKey] >= supportBank.low - 2 && support[acrossKey] <= supportBank.high + 2) {
                var options = [supportBank.low - 3, supportBank.high + 3];
                if(Math.abs(options[1] - support[acrossKey]) < Math.abs(options[0] - support[acrossKey]))
                    options.reverse();
                for(var option = 0; option < options.length; ++option) {
                    var next = coordinates(support[alongKey], options[option]);
                    if(reservations.IsWater(c, next.x, next.y) || reservations.IsHardTerrain(c, next.x, next.y))
                        continue;
                    support[acrossKey] = options[option];
                    break;
                }
                if(option === options.length)
                    return false;
            }
        }

        layers.chasm = MapGen.Layers.Create(c.Width, c.Height, 0);
        var low = across, high = 0;
        for(var index = 0; index < along; ++index) {
            low = Math.min(low, banks[index].low);
            high = Math.max(high, banks[index].high);
            for(var d = banks[index].low; d <= banks[index].high; ++d) {
                var cell = coordinates(index, d);
                if(verticalBridge ? index >= crossing - 1 && index <= crossing + 2 : index === crossing)
                    continue;
                if(reservations.IsWater(c, cell.x, cell.y))
                    continue;
                layers.chasm[cell.x][cell.y] = 1;
                layers.blocked[cell.x][cell.y] = 1;
                MapGen.Layers.ClaimCell(layers.owner, cell.x, cell.y, MapGen.Layers.Owner.CLIFF);
                if(index === 0 || index === along - 1)
                    tiles[cell.x][cell.y] = 327;
            }
        }

        var bankAtBridge = banks[crossing];
        var bridge = verticalBridge ? this.VerticalChasmBridge(c, tiles, crossing - 1, bankAtBridge) :
            this.HorizontalChasmBridge(c, tiles, crossing, bankAtBridge);
        reservations.Apply(c);
        c.Layers.landmarkTiles = tiles;
        c.AtlasLandmark = {kind:"purple_chasm",
            bounds:verticalBridge ? {x:0, y:low, width:c.Width, height:high - low + 1} :
                {x:low, y:0, width:high - low + 1, height:c.Height},
            bridge:bridge};
        return true;
    },

    VerticalChasmBridge: function(c, tiles, left, bank) {
        var reservations = MapGen.Layout.Reservations;
        var length = bank.high - bank.low + 1;
        for(var y = bank.low; y <= bank.high; ++y) {
            var first = y - bank.low, last = bank.high - y;
            // The long end panel sits between a short panel and its lower cap.
            var panel = first === 1 || (last === 1 && length % 2 === 0) ? 372 :
                first > 1 && (first % 2 === 0 || last === 0) ? 392 : 352;
            var rail = first < 3 ? 145 : first < 6 ? 165 : 185;
            tiles[left][y] = rail;
            tiles[left + 1][y] = panel;
            tiles[left + 2][y] = panel + 2;
            tiles[left + 3][y] = rail + 1;
        }
        for(var side = 0; side < 2; ++side) {
            var entry = side ? bank.high + 1 : bank.low - 1;
            tiles[left + 1][entry] = 266;
            tiles[left + 2][entry] = 268;
        }
        reservations.Rect(c, {minX:left, maxX:left + 3, minY:bank.low - 2, maxY:bank.high + 2},
            reservations.CLEAR | reservations.DRY);
        return {axis:"vertical", x:left, y:bank.low, length:length};
    },

    HorizontalChasmBridge: function(c, tiles, y, bank) {
        var reservations = MapGen.Layout.Reservations;
        for(var x = bank.low - 1; x <= bank.high + 1; ++x) {
            var floor = x < bank.low + 1 ? 161 + x - bank.low :
                x > bank.high - 1 ? 163 + x - bank.high : 162;
            tiles[x][y] = floor;
            tiles[x][y + 1] = floor + 20;
        }
        reservations.Rect(c, {minX:bank.low - 2, maxX:bank.high + 2, minY:y, maxY:y},
            reservations.CLEAR | reservations.DRY);
        return {axis:"horizontal", x:bank.low - 1, y:y, length:bank.high - bank.low + 3};
    },

    WallBand: function(c, tiles, family) {
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 75831);
        var width = 9 + hash % 12;
        var height = family.middle[0].length;
        var rect = this.Fit(c, width, height, true) || this.Fit(c, 7, height, true);
        if(!rect)
            return null;
        var layers = c.Layers;
        var owner = MapGen.Layers.Owner.CLIFF;
        for(var col = 0; col < rect.width; ++col) {
            var strip = col === 0 ? family.left : col === rect.width - 1 ? family.right :
                family.middle[(col - 1) % family.middle.length];
            for(var row = 0; row < height; ++row) {
                var x = rect.x + col, y = rect.y + row;
                tiles[x][y] = strip[row];
                if(family.solidRows ? family.solidRows[row] : row !== height - 1) {
                    layers.blocked[x][y] = 1;
                    MapGen.Layers.ClaimCell(layers.owner, x, y, owner);
                }
            }
        }
        return rect;
    },

    IndustrialPlatforms: function(c, tiles) {
        if(this.IndustrialFacility(c, tiles))
            return true;
        var pieces = [];
        // Atlas centre-hit data distinguishes the deck, rails, faces, and skirts.
        var solid = [2, 3, 23, 33, 34, 46, 53, 54, 60, 64, 66, 80, 89, 90,
            106, 280, 303, 304, 307, 308, 320, 329, 342, 343];
        var area = c.Width * c.Height;
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 39131);
        var frontCount = area >= 2500 ? 2 : 1;
        for(var i = 0; i < frontCount; ++i) {
            var width = 11 + ((hash >>> (i * 7)) % 5) * 2;
            var platform = this.Fit(c, width, 6, true, tiles) || this.Fit(c, 9, 6, true, tiles);
            if(!platform)
                continue;
            var strips = [];
            for(var x = 0; x < platform.width; ++x) {
                var right = platform.width - x;
                strips.push(x === 0 ? [2, 60, 80, 320, 361, 322] :
                    x === 1 ? [3, 301, 303, 23, 362, 382] :
                    right === 3 ? [3, 84, 64, 23, 363, 383] :
                    right === 2 ? [46, 66, 106, 329, 368, 383] :
                    right === 1 ? [322, 322, 322, 32, 369, 388] :
                    x % 2 === 0 ? [3, 84, 64, 89, 109, 383] : [3, 84, 64, 90, 110, 383]);
            }
            var rows = [];
            for(var y = 0; y < platform.height; ++y) {
                var row = [];
                for(var col = 0; col < strips.length; ++col)
                    row.push(strips[col][y]);
                rows.push(row);
            }
            this.PaintAtlasPiece(c, tiles, platform, rows, solid);
            pieces.push({kind:"platform", bounds:platform});
        }
        var towerCount = area >= 1800 ? 2 : 1;
        for(var j = 0; j < towerCount; ++j) {
            var height = 6 + (hash >>> (10 + j * 5)) % 4;
            var tower = this.Fit(c, 3, height, true, tiles) || this.Fit(c, 3, 6, true, tiles);
            if(!tower)
                continue;
            var levels = [[33, 3, 34], [60, 301, 304], [53, 303, 54], [307, 23, 308]];
            while(levels.length < tower.height - 1)
                levels.push([342, 343, 280]);
            levels.push([359, 363, 140]);
            this.PaintAtlasPiece(c, tiles, tower, levels, solid);
            pieces.push({kind:"tower", bounds:tower});
        }
        var plaza = this.Fit(c, 8 + (hash >>> 18) % 8, 6 + (hash >>> 23) % 4, false, tiles) ||
            this.Fit(c, 6, 5, false, tiles);
        if(plaza) {
            var floor = [];
            for(var py = 0; py < plaza.height; ++py) {
                var cap = py === 0 ? [247, 269, 248] : py === plaza.height - 1 ?
                    [267, 289, 268] : [287, 244, 288];
                var paving = [cap[0]];
                while(paving.length < plaza.width - 1)
                    paving.push(cap[1]);
                paving.push(cap[2]);
                floor.push(paving);
            }
            this.PaintAtlasPiece(c, tiles, plaza, floor, solid);
            pieces.push({kind:"plaza", bounds:plaza});
        }
        MapGen.Layout.Reservations.Apply(c);
        if(pieces.length)
            c.AtlasLandmark = {kind:"industrial_platforms", pieces:pieces};
        return pieces.length > 0;
    },

    IndustrialFacility: function(c, tiles) {
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 38231);
        var walls = [3, 33, 34, 42, 53, 54, 62, 64, 82, 105, 124, 304, 303,
            307, 308, 23, 89, 90, 91, 92, 347];
        var sizes = [
            [Math.ceil(c.Width * 0.59), Math.ceil(c.Height * 0.29),
                Math.ceil(c.Width * 0.27), Math.ceil(c.Height * 0.22)],
            [Math.ceil(c.Width * 0.47), Math.ceil(c.Height * 0.23),
                Math.ceil(c.Width * 0.23), Math.ceil(c.Height * 0.18)],
            [Math.ceil(c.Width * 0.38), Math.ceil(c.Height * 0.18),
                Math.ceil(c.Width * 0.19), Math.ceil(c.Height * 0.12)],
            [18, 5, 8, 3]
        ];
        for(var variant = 0; variant < sizes.length * 2; ++variant) {
            var size = sizes[variant >> 1];
            var width = Math.max(18, size[0]), upper = Math.max(5, size[1]);
            var leg = Math.max(8, size[2]), lower = Math.max(3, size[3]);
            var spare = width - leg;
            var left = ((hash + variant) & 1) ? spare - 4 : 4;
            var right = left + leg - 1;
            var height = upper + lower + 4;
            var rows = [], footprint = [];
            for(var y = 0; y < height; ++y) {
                var row = [];
                for(var x = 0; x < width; ++x) {
                    var tile = -1;
                    if(y === 0)
                        tile = x === 0 ? 33 : x === width - 1 ? 34 : 3;
                    else if(y === 1)
                        tile = x === 0 ? 42 : x === 1 ? 301 :
                            x === width - 2 ? 304 : x === width - 1 ? 270 : 84;
                    else if(y < upper)
                        tile = x === 0 ? 42 : x === 1 ? 63 : x === width - 2 ? 124 :
                            x === width - 1 ? 322 : 262;
                    else if(y < upper + 4 && (x < left || x > right))
                        tile = this.IndustrialFront(y - upper, x, width, left, right);
                    else if(x >= left && x <= right) {
                        if(y < upper + lower) {
                            tile = x === left ? (y === upper ? 82 : 62) :
                                x === left + 1 && y > upper ? 63 :
                                x === right ? (y === upper ? 105 : 124) : 262;
                        } else {
                            tile = this.IndustrialFront(y - upper - lower, x - left, leg);
                        }
                    }
                    row.push(tile);
                }
                rows.push(row);
            }
            var lowerStair = left + Math.floor(leg / 2) - 2;
            var wingStart = left > 4 ? 0 : right + 1;
            var wingEnd = left > 4 ? left : width;
            var upperStair = Math.floor((wingStart + wingEnd) / 2) - 2;
            var bay = null;
            if(upper >= 11 && wingEnd - wingStart >= 15) {
                var bayLeft = wingStart + 3;
                var bayTop = Math.max(4, Math.floor(upper * 0.47));
                bay = {x:bayLeft, y:bayTop, width:5, height:upper + 4 - bayTop};
                this.IndustrialServiceBay(rows, bay);
                upperStair = wingEnd - 6;
            }
            this.IndustrialStair(rows, upperStair, upper);
            this.IndustrialStair(rows, lowerStair, upper + lower);
            for(var r = 0; r < height; ++r)
                footprint.push(rows[r].map(function(id) { return id < 0 ? 0 : walls.indexOf(id) >= 0 ? 2 : 1; }));
            var rect = this.Fit(c, width, height, false, tiles, null, footprint);
            if(!rect)
                continue;
            this.IndustrialDeckFixtures(c, rect, rows);
            var reservations = MapGen.Layout.Reservations;
            for(var dy = 0; dy < height; ++dy) {
                for(var dx = 0; dx < width; ++dx) {
                    var kind = footprint[dy][dx];
                    if(!kind)
                        continue;
                    var tx = rect.x + dx, ty = rect.y + dy;
                    tiles[tx][ty] = rows[dy][dx];
                    c.Layers.blocked[tx][ty] = kind === 2 ? 1 : 0;
                    if(kind === 2)
                        MapGen.Layers.ClaimCell(c.Layers.owner, tx, ty, MapGen.Layers.Owner.CLIFF);
                    else
                        reservations.Rect(c, {minX:tx, maxX:tx, minY:ty, maxY:ty},
                            reservations.CLEAR | reservations.DRY);
                }
            }
            reservations.Apply(c);
            c.AtlasLandmark = {kind:"industrial_platforms", pieces:[{kind:"facility", bounds:rect}],
                stairs:[{x:rect.x + upperStair + 1, y:rect.y + upper},
                    {x:rect.x + lowerStair + 1, y:rect.y + upper + lower}],
                serviceBay:bay && {x:rect.x + bay.x, y:rect.y + bay.y, width:bay.width, height:bay.height}};
            return true;
        }
        return false;
    },

    IndustrialFront: function(row, x, width, left, right) {
        var start = [[53, 303], [307, 91], [359, 111], [382, 383]];
        var end = [54, 308, 140, 388];
        if(x < 2)
            return start[row][x];
        if(x === width - 1)
            return end[row];
        if(x === left - 1 || x === right + 1)
            return row === 0 ? 64 : row === 1 ? 23 : row === 2 ? 363 : 383;
        if(x === 2)
            return [64, 92, 112, 383][row];
        var face = x % 3;
        return row === 0 ? 64 : row === 1 ? [89, 90, 23][face] :
            row === 2 ? [109, 110, 363][face] : 383;
    },

    IndustrialStair: function(rows, left, top) {
        var stair = [[64, 325, 326, 64], [344, 345, 346, 347],
            [364, 365, 366, 367], [383, 386, 387, 383]];
        for(var row = 0; row < stair.length; ++row)
            for(var col = 0; col < stair[row].length; ++col)
                rows[top + row][left + col] = stair[row][col];
    },

    IndustrialServiceBay: function(rows, bounds) {
        // An inset lower-floor lane has a south-facing wall at its blind end.
        var cap = [[105, 64, 64, 64, 82], [124, 89, 90, 23, 42],
            [124, 109, 110, 363, 42], [124, 383, 383, 383, 42]];
        var lane = [124, 322, 322, 322, 42];
        var mouth = [[105, 322, 322, 322, 82], [308, 322, 322, 322, 307],
            [140, 322, 322, 322, 359], [388, 322, 322, 322, 382]];
        for(var row = 0; row < bounds.height; ++row) {
            var art = row < cap.length ? cap[row] :
                row >= bounds.height - mouth.length ? mouth[row - bounds.height + mouth.length] : lane;
            for(var col = 0; col < bounds.width; ++col)
                rows[bounds.y + row][bounds.x + col] = art[col];
        }
    },

    IndustrialDeckFixtures: function(c, rect, rows) {
        var artwork = [[206, 207], [226, 227]];
        for(var y = 3; y + 2 < rect.height; y += 4) {
            for(var x = 4; x + 2 < rect.width; x += 5) {
                if(MapGen.Random.HashTile(c.Seed, rect.x + x, rect.y + y, 13757) % 3 === 0)
                    continue;
                var fits = true;
                for(var dy = -1; dy <= 2; ++dy) {
                    for(var dx = -1; dx <= 2; ++dx)
                        fits = fits && rows[y + dy][x + dx] === 262;
                }
                if(!fits)
                    continue;
                for(var fy = 0; fy < 2; ++fy)
                    for(var fx = 0; fx < 2; ++fx)
                        rows[y + fy][x + fx] = artwork[fy][fx];
            }
        }
    },

    PaintAtlasPiece: function(c, tiles, rect, rows, solid, sparse) {
        var reservations = MapGen.Layout.Reservations;
        for(var y = 0; y < rect.height; ++y) {
            for(var x = 0; x < rect.width; ++x) {
                var tx = rect.x + x, ty = rect.y + y;
                var tile = rows[y][x];
                if(sparse && tile < 0)
                    continue;
                tiles[tx][ty] = tile;
                var blocked = solid.indexOf(tile) >= 0;
                c.Layers.blocked[tx][ty] = blocked ? 1 : 0;
                if(blocked)
                    MapGen.Layers.ClaimCell(c.Layers.owner, tx, ty, MapGen.Layers.Owner.CLIFF);
                if(sparse)
                    reservations.Rect(c, {minX:tx, maxX:tx, minY:ty, maxY:ty},
                        reservations.CLEAR | reservations.DRY);
            }
        }
        if(!sparse)
            reservations.Rect(c, {minX:rect.x, minY:rect.y, maxX:rect.x + rect.width - 1,
                maxY:rect.y + rect.height - 1}, reservations.CLEAR | reservations.DRY);
    },

    FacilityHalls: function(c, tiles) {
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 42119);
        var solid = [5, 6, 7, 9, 10, 11, 12, 27, 45, 46, 47, 65, 67, 273];
        var proportions = [[0.66, 0.43], [0.36, 0.72], [0.54, 0.59]];
        var aspect = proportions[hash % proportions.length];
        var majorWidth = Math.min(40, Math.max(13, Math.floor(c.Width * aspect[0])));
        var majorHeight = Math.min(38, Math.max(14, Math.floor(c.Height * aspect[1])));
        var sizes = [[majorWidth, majorHeight],
            [Math.max(13, Math.floor(majorWidth * 0.8)), Math.max(14, Math.floor(majorHeight * 0.8))],
            [17, 18], [14, 15], [13, 14]];
        var opening = [[27, 92, 4, 25], [47, 92, 4, 45], [67, 92, 4, 65], [87, 167, 4, 85]];
        var faces = [[5, 6, 7], [45, 46, 47], [65, 9, 67], [85, 86, 87]];
        for(var i = 0; i < sizes.length; ++i) {
            var width = sizes[i][0], height = sizes[i][1];
            if(width < 13 || height < 14)
                continue;
            var rows = [];
            for(var y = 0; y < height; ++y) {
                var row = [];
                for(var x = 0; x < width; ++x)
                    row.push(x === 0 || x === width - 2 ? 12 : x === width - 1 ? 92 : 4);
                rows.push(row);
            }
            var south = height - 4;
            var chamberCount = height >= 28 ? 3 + ((hash >>> 6) & 1) : height >= 18 ? 2 : 1;
            var previousGate = -1;
            var gates = [];
            var gateColumns = [2, Math.floor((width - 4) / 2), width - 6];
            for(var j = 0; j <= chamberCount; ++j) {
                var roll = MapGen.Random.HashTile(c.Seed, i, j, 42121);
                var top = Math.floor(j * south / chamberCount);
                if(j > 0 && j < chamberCount)
                    top += (roll % 3) - 1;
                var gateIndex = previousGate < 0 ? (roll >>> 4) % 3 :
                    (previousGate + 1 + ((roll >>> 4) & 1)) % 3;
                var gate = gateColumns[gateIndex];
                previousGate = gateIndex;
                for(var depth = 0; depth < faces.length; ++depth) {
                    for(var col = 0; col < width - 1; ++col) {
                        var side = col === 0 ? 0 : col === width - 2 ? 2 : 1;
                        var insideGate = col >= gate && col < gate + opening[depth].length;
                        var machinery = !insideGate && side === 1 && col % 5 === 2 &&
                            Math.abs(col - gate - 1) >= 4;
                        rows[top + depth][col] = insideGate ? opening[depth][col - gate] :
                            machinery && depth >= 2 ? (depth === 2 ? 273 : 293) : faces[depth][side];
                    }
                }
                gates.push({x:gate + 2, y:top});
            }
            var footprint = rows.map(function(row) {
                return row.map(function(tile) { return solid.indexOf(tile) >= 0 ? 2 : 1; });
            });
            var rect = this.Fit(c, width, height, false, tiles, null, footprint);
            if(!rect)
                continue;
            var reservations = MapGen.Layout.Reservations;
            this.PaintAtlasPiece(c, tiles, rect, rows, solid);
            gates = gates.map(function(gate) { return {x:rect.x + gate.x, y:rect.y + gate.y}; });
            for(var g = 0; g < gates.length; g += gates.length - 1) {
                var apron = g ? gates[g].y + 4 : gates[g].y - 2;
                reservations.Rect(c, {minX:gates[g].x, maxX:gates[g].x, minY:apron, maxY:apron + 1},
                    reservations.CLEAR | reservations.DRY);
            }
            reservations.Apply(c);
            c.AtlasLandmark = {kind:"facility_halls", bounds:rect, gates:gates};
            return true;
        }
        return false;
    },

    FacilityServiceBays: function(c, tiles) {
        // Observed wall, kerb and basin courses in CF1 Interior. Both banks
        // meet the same dry service aisle but can have different widths.
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 42171);
        var west = 7 + hash % 6, east = 7 + (hash >>> 5) % 6;
        var aisleWidth = 3 + (hash >>> 10) % 3, depth = 4 + (hash >>> 14) % 6;
        var solid = [5,6,7,9,45,46,47,65,67,85,87,62,111,112,329,330,347,350,367,368];
        function repeated(tile, count) {
            var row = [];
            for(var i = 0; i < count; ++i) row.push(tile);
            return row;
        }
        function bay(width, length, side) {
            var rows = [[4,5].concat(repeated(6,width-2),[7,4]),
                [4,45].concat(repeated(46,width-2),[47,4]),
                [4,65].concat(repeated(9,width-2),[67,4]),
                [4,85,347,329].concat(repeated(330,width-5),[350,87,4])];
            for(var y = 0; y < length; ++y) {
                var recess = [];
                for(var x = 0; x < width-4; ++x) {
                    var roll = MapGen.Random.HashTile(c.Seed,x,y,42173+side);
                    recess.push(roll % 3 === 0 ? 367 : 368);
                }
                rows.push((y === length-1 ? [111,112,387] : [4,4,387]).concat(recess,[388,4,4]));
            }
            rows.push([131,132,294].concat(repeated(393,width-4),[62,4,4]));
            return rows;
        }
        var sizes = [[west,east,depth],[Math.max(6,west-2),Math.max(6,east-2),Math.max(4,depth-2)],
            [6,6,4]];
        for(var i = 0; i < sizes.length; ++i) {
            var size = sizes[i], left = bay(size[0],size[2],0), right = bay(size[1],size[2],1);
            var rows = left.map(function(row,index) { return row.concat(repeated(4,aisleWidth), right[index]); });
            var width = rows[0].length;
            rows.unshift(repeated(4,width));
            rows.push(repeated(4,width));
            var footprint = rows.map(function(row) {
                return row.map(function(tile) { return solid.indexOf(tile) >= 0 ? 2 : 1; });
            });
            var rect = this.Fit(c,width,rows.length,false,tiles,null,footprint);
            if(!rect) continue;
            this.PaintAtlasPiece(c,tiles,rect,rows,solid);
            var aisle = {x:rect.x+left[0].length,y:rect.y,width:aisleWidth,height:rect.height};
            MapGen.Layout.Reservations.Apply(c);
            c.AtlasLandmark = {kind:"facility_service_bays",bounds:rect,aisle:aisle,bays:[
                {x:rect.x+3,y:rect.y+5,width:size[0]-4,height:size[2]},
                {x:aisle.x+aisle.width+3,y:rect.y+5,width:size[1]-4,height:size[2]}]};
            return true;
        }
        return false;
    },

    FacilityGalleries: function(c, tiles) {
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 42143);
        var solid = [9, 27, 45, 46, 47, 65, 67];
        var sizes = [[c.Width >= 65 ? 5 : 4, Math.min(21, Math.floor(c.Height * 0.40))],
            [3, Math.min(16, Math.floor(c.Height * 0.36))], [2, 8]];
        for(var i = 0; i < sizes.length; ++i) {
            var count = sizes[i][0], length = sizes[i][1];
            if(length < 8)
                continue;
            // The open north edge and vertical bays follow mapm51's
            // proportions. The doors use mapm70's walk-through wall face.
            // These bays meet a single cross hall south of the doors.
            var gallery = [4, 25, 4], lintel = [4, 45, 46];
            var face = [4, 65, 9], foot = [4, 85, 86];
            var lanes = [];
            for(var lane = 0; lane < count; ++lane) {
                var gap = 3 + ((hash >>> (lane * 2)) & 3);
                var floor = [];
                for(var f = 0; f < gap; ++f)
                    floor.push(4);
                lanes.push({x:gallery.length + 2, width:gap});
                gallery = gallery.concat([27, 92], floor, [25, 4]);
                lintel = lintel.concat([47, 92], floor, [45, 46]);
                face = face.concat([67, 92], floor, [65, 9]);
                foot = foot.concat([87, 167], floor, [85, 86]);
            }
            gallery = gallery.concat([27, 92, 4]);
            lintel = lintel.concat([47, 92, 4]);
            face = face.concat([67, 92, 4]);
            foot = foot.concat([87, 167, 4]);
            var width = gallery.length;
            var hallFloor = [];
            for(var col = 0; col < width; ++col)
                hallFloor.push(4);
            var rows = [];
            for(var y = 0; y < length; ++y)
                rows.push(gallery.slice(0));
            // Keep floor wear as a small coherent motif, with dry floor
            // between it and the wall or door transition.
            for(var detail = 0; detail < lanes.length; ++detail) {
                if(lanes[detail].width < 4)
                    continue;
                var wear = MapGen.Random.HashTile(c.Seed, detail, length, 42161);
                var wx = lanes[detail].x + 1;
                var wy = 2 + wear % (length - 4);
                rows[wy][wx] = 13;
                rows[wy][wx + 1] = 53;
                rows[wy + 1][wx] = 33;
                rows[wy + 1][wx + 1] = 34;
            }
            rows = rows.concat([lintel, face, foot, hallFloor, hallFloor, hallFloor]);
            var footprint = rows.map(function(row) {
                return row.map(function(tile) { return solid.indexOf(tile) >= 0 ? 2 : 1; });
            });
            var rect = this.Fit(c, width, rows.length, false, tiles, null, footprint, true);
            if(!rect)
                continue;
            this.PaintAtlasPiece(c, tiles, rect, rows, solid);
            MapGen.Layout.Reservations.Apply(c);
            lanes.forEach(function(lane) { lane.x += rect.x; });
            c.AtlasLandmark = {kind:"facility_galleries", bounds:rect, lanes:lanes,
                facadeY:rect.y + length, crossHallY:rect.y + length + 4};
            return true;
        }
        return false;
    },

    FacilityRockRidges: function(c, tiles) {
        // CF1 mapm44 uses four repeating courses and a tapered south end
        // for ridges that continue through the north map boundary.
        var courses = [
            [16, 17, 18, 19, 96, 97, 98, 99],
            [36, 37, 38, 39, 116, 117, 118, 119],
            [56, 57, 58, 59, 136, 137, 138, 139],
            [76, 77, 78, 79, 156, 157, 158, 159]
        ];
        var tip = [
            [56, 57, 58, 295, 296, 297, 138, 139],
            [76, 77, 314, 315, 316, 317, 158, 159],
            [16, 17, 334, 335, 336, 337, 98, 99],
            [36, 124, 125, 355, 356, 357, 126, 119],
            [4, 144, 145, 106, 107, 108, 146, 4]
        ];
        var dry = [4, 16, 36, 76, 99, 106, 107, 108, 119, 144, 145, 146, 159];
        var solid = [];
        courses.concat(tip).forEach(function(row) {
            row.forEach(function(tile) {
                if(dry.indexOf(tile) < 0 && solid.indexOf(tile) < 0)
                    solid.push(tile);
            });
        });
        var ridges = [];
        var count = c.Width * c.Height >= 2500 ? 2 : 1;
        var maxRepeats = Math.max(1, Math.min(4, Math.floor((c.Height * 0.50 - 5) / 4)));
        for(var i = 0; i < count; ++i) {
            var preferred = 1 + MapGen.Random.HashTile(c.Seed, i, c.Height, 42131) % maxRepeats;
            for(var repeats = preferred; repeats >= 0; --repeats) {
                var rows = [];
                for(var j = 0; j < repeats; ++j)
                    rows = rows.concat(courses);
                // Two transition courses meet the taper. Flat floor along
                // its sides provides the observed west and east atlas joins.
                rows = rows.concat(courses.slice(0, 2), tip).map(function(row) {
                    return [4].concat(row, [4]);
                });
                rows.push([4, 4, 4, 4, 4, 4, 4, 4, 4, 4]);
                var footprint = rows.map(function(row) {
                    return row.map(function(tile) { return solid.indexOf(tile) >= 0 ? 2 : 1; });
                });
                var rect = this.Fit(c, rows[0].length, rows.length, true, tiles, null, footprint, true);
                if(!rect)
                    continue;
                this.PaintAtlasPiece(c, tiles, rect, rows, solid);
                ridges.push(rect);
                break;
            }
        }
        if(ridges.length) {
            MapGen.Layout.Reservations.Apply(c);
            c.AtlasLandmark.rockRidges = ridges;
        }
    },

    FacilityPipeRacks: function(c, tiles) {
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 42181);
        if(hash % 4 === 0)
            return;
        var rackCount = 2 + (c.Width * c.Height >= 2500 ? (hash >>> 5) % 2 : 0);
        var sections = 1 + (hash >>> 9) % 4;
        // The campaign uses horizontal pipe runs with clear floor between
        // them. These starter sections all end at the same repeat joint.
        var starters = [[200,202],[222,202],[200,226,202],[222,224,202]];
        for(var span = sections; span > 0; --span) {
            var width = 6 + span * 2;
            var floor = [], clear = [];
            for(var x = 0; x < width; ++x) {
                floor.push(4);
                clear.push(1);
            }
            var rows = [floor], footprint = [clear];
            for(var rack = 0; rack < rackCount; ++rack) {
                var choice = MapGen.Random.HashTile(c.Seed, rack, span, 42187);
                var pipes = starters[choice % starters.length].slice();
                for(var section = 0; section < span; ++section)
                    pipes.push(201,202);
                pipes.push((choice >>> 6) % 3 === 0 ? 227 : 203);
                var row = [4].concat(pipes);
                while(row.length < width)
                    row.push(4);
                rows.push(row, floor);
                footprint.push(row.map(function(tile) { return tile === 4 ? 1 : 2; }), clear);
            }
            var rect = this.Fit(c, width, rows.length, false, tiles, null, footprint);
            if(!rect)
                continue;
            this.PaintAtlasPiece(c, tiles, rect, rows, []);
            MapGen.Layout.Reservations.Apply(c);
            c.AtlasLandmark.pipeRacks = {kind:"facility_pipe_racks",bounds:rect,racks:rackCount};
            return;
        }
    },

    FacilityCheckpoint: function(c, tiles) {
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 42323);
        if(hash % 3 === 0)
            return;
        var left = 4 + (hash >>> 3) % 6, right = 4 + (hash >>> 9) % 6;
        var gap = 3 + (hash >>> 15) % 3;
        var faces = [[5,6,7],[45,46,47],[65,9,67],[85,86,87]];
        var solid = [5,6,7,45,46,47,65,9,67];
        var get = MapGen.Layers.Get;
        for(var size = 0; size < 2; ++size) {
            var width = left + gap + right + 2;
            var floor = [];
            for(var x = 0; x < width; ++x)
                floor.push(4);
            var rows = [floor];
            for(var row = 0; row < faces.length; ++row) {
                var face = faces[row], strip = floor.slice();
                for(var col = 1; col < width - 1; ++col) {
                    if(col <= left)
                        strip[col] = face[col === 1 ? 0 : col === left ? 2 : 1];
                    else if(col > left + gap)
                        strip[col] = face[col === left + gap + 1 ? 0 : col === width - 2 ? 2 : 1];
                }
                rows.push(strip);
            }
            rows.push(floor);
            var footprint = rows.map(function(row) {
                return row.map(function(tile) { return tile === 4 ? 1 : 2; });
            });
            var gateOffset = left + 1;
            var rect = this.Fit(c,width,rows.length,false,tiles,function(x,y) {
                var score = 0;
                for(var gx = x + gateOffset; gx < x + gateOffset + gap; ++gx)
                    for(var gy = y + 1; gy < y + rows.length - 1; ++gy)
                        score += get(c.Layers.path,gx,gy,0) ? 1 : 0;
                return score;
            },footprint);
            if(rect) {
                this.PaintAtlasPiece(c,tiles,rect,rows,solid);
                MapGen.Layout.Reservations.Apply(c);
                c.AtlasLandmark.checkpoint = {kind:"facility_checkpoint",bounds:rect,
                    aisle:{x:rect.x+gateOffset,y:rect.y,width:gap,height:rect.height}};
                return;
            }
            left = Math.max(4,left-2);
            right = Math.max(4,right-2);
        }
    },

    FacilityCompound: function(c, tiles, annex) {
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 42931);
        var rect = !annex && this.Fit(c, 13 + hash % 6, 13 + (hash >>> 6) % 6, true, tiles);
        rect = rect || this.Fit(c, 11, 12, true, tiles) || this.Fit(c, 9, 11, true, tiles);
        if(!rect)
            return null;
        var south = rect.height - 6;
        var door = Math.floor(rect.width / 2) - 2;
        var rear = [[5, 6, 7], [10, 46, 11], [12, 9, 12], [12, 86, 12]];
        var front = [[30, 6, 32], [45, 46, 47], [65, 9, 67], [85, 86, 87]];
        // End caps flank the two dry lanes through the south wall.
        var opening = [[27, 92, 4, 25], [47, 92, 4, 45], [67, 92, 4, 65], [87, 167, 4, 85]];
        var rows = [];
        for(var y = 0; y < rect.height; ++y) {
            var row = [];
            for(var x = 0; x < rect.width; ++x) {
                var side = x === 0 ? 0 : x === rect.width - 2 ? 2 : 1;
                var tile = 4;
                if(y < 4)
                    tile = rear[y][side];
                else if(y >= south && y < south + 4)
                    tile = x >= door && x < door + 4 ? opening[y - south][x - door] : front[y - south][side];
                else if(y < south)
                    tile = side !== 1 ? 12 : x === 1 ? 92 : 4;
                if(x === rect.width - 1)
                    tile = y === south + 3 ? 167 : y > 0 && y < south + 3 ? 92 : 4;
                if(y === south && x === 1)
                    tile = 31;
                row.push(tile);
            }
            rows.push(row);
        }
        this.PaintAtlasPiece(c, tiles, rect, rows, [5, 6, 7, 9, 10, 11, 12, 25, 27,
            30, 31, 32, 45, 46, 47, 65, 67]);
        MapGen.Layout.Reservations.Apply(c);
        return {kind:"facility_compound", bounds:rect,
            entrance:{x:rect.x + door + 1, y:rect.y + south, width:2, height:4}};
    },

    DryFootprintFits: function(c, rect, flagsToAvoid) {
        var reservations = MapGen.Layout.Reservations;
        for(var y = rect.y; y < rect.y + rect.height; ++y) {
            for(var x = rect.x; x < rect.x + rect.width; ++x) {
                if(reservations.IsWater(c, x, y) || reservations.IsHardTerrain(c, x, y) ||
                    (reservations.At(c, x, y) & (reservations.FLOOR | reservations.DETAIL | (flagsToAvoid || 0))) ||
                    MapGen.Layers.Get(c.Layers.occupied, x, y, 0))
                    return false;
            }
        }
        return true;
    },

    DesertTrench: function(c, tiles) {
        var best = null, bend = null, bestScore = -Infinity, bendScore = -Infinity;
        var limit = Math.min(16, Math.floor(c.Height / 2), Math.floor((c.Width - 2) / 2));
        var reservations = MapGen.Layout.Reservations;
        var get = MapGen.Layers.Get;
        var dry = MapGen.Layers.Create(c.Width, c.Height, 0);
        for(var ty = 0; ty < c.Height; ++ty) {
            for(var tx = 0; tx < c.Width; ++tx) {
                if(tiles[tx][ty] < 0 && this.DryFootprintFits(c, {x:tx, y:ty, width:1, height:1}))
                    dry[tx][ty] = 1;
            }
        }
        var fits = function(x, y, width) {
            for(var col = 0; col < width; ++col)
                if(!get(dry, x + col, y, 0))
                    return false;
            return true;
        };
        for(var step = -2; step <= 2; step += 4) {
            // Each original row is four tiles wide and shifts two cells from the previous row.
            var spans = MapGen.Layers.Create(c.Width, c.Height, 0);
            for(var y = c.Height - 1; y >= 0; --y) {
                for(var x = 0; x + 4 <= c.Width; ++x) {
                    if(!fits(x, y, 4))
                        continue;
                    var length = Math.min(limit, 1 + get(spans, x + step, y + 1, 0));
                    spans[x][y] = length;
                    if(length < 5)
                        continue;
                    var endX = x + (length - 1) * step;
                    var atEdge = y === 0 || x <= 1 || x + 5 >= c.Width ||
                        y + length === c.Height || endX <= 1 || endX + 5 >= c.Width;
                    var noise = MapGen.Random.HashTile(c.Seed, x, y, step > 0 ? 29443 : 93563) / 4294967296;
                    var score = length + (atEdge ? 3 : 0) + noise;
                    if(score > bestScore) {
                        best = {x:x, y:y, step:step, rows:length};
                        bestScore = score;
                    }
                }
            }
            for(var by = 4; by + 4 < c.Height; ++by) {
                for(var bx = 0; bx + 6 <= c.Width; ++bx) {
                    var belowX = bx + (step > 0 ? 4 : -2);
                    var below = Math.min(10, get(spans, belowX, by + 1, 0));
                    if(below < 4 || !fits(bx, by, 6))
                        continue;
                    var aboveX = bx + (step > 0 ? 2 : 0);
                    var above = 0;
                    while(above < 10 && fits(aboveX + above * step, by - 1 - above, 4))
                        ++above;
                    if(above < 4)
                        continue;
                    var turnScore = 2 * Math.min(above, below) + Math.max(above, below) / 2 +
                        MapGen.Random.HashTile(c.Seed, bx, by, 86371) / 4294967296;
                    if(turnScore > bendScore) {
                        bend = {x:bx, y:by, step:step, above:above, below:below};
                        bendScore = turnScore;
                    }
                }
            }
        }
        if(!best)
            return null;
        var rows = [];
        var paintRow = function(x, y, art) {
            for(var col = 0; col < art.length; ++col)
                tiles[x + col][y] = art[col];
            reservations.Rect(c, {minX:x, minY:y, maxX:x + art.length - 1, maxY:y},
                reservations.CLEAR | reservations.DRY);
            rows.push({x:x, y:y, width:art.length});
        };
        var west = [362, 363, 364, 365], east = [382, 383, 384, 385];
        if(bend && bend.above + bend.below + 1 >= best.rows) {
            var rightward = bend.step > 0;
            for(var up = bend.above - 1; up >= 0; --up)
                paintRow(bend.x + (rightward ? 2 : 0) + up * bend.step, bend.y - 1 - up,
                    rightward ? west : east);
            paintRow(bend.x, bend.y, [362, 363, 364, 383, 384, 385]);
            for(var down = 0; down < bend.below; ++down)
                paintRow(bend.x + (rightward ? 4 : -2) + down * bend.step, bend.y + 1 + down,
                    rightward ? east : west);
        } else {
            bend = null;
            for(var row = 0; row < best.rows; ++row)
                paintRow(best.x + row * best.step, best.y + row, best.step > 0 ? east : west);
        }
        reservations.Apply(c);
        return {rows:rows, bend:!!bend};
    },

    PavedRoad: function(c, tiles) {
        var start = c.Anchors.start;
        var objective = c.Anchors.objective || start;
        var bridge = this.FindPavedBridge(c, (start.y + objective.y) / 2);
        if(bridge) {
            var bend = this.FindBridgeRoadBend(c, bridge);
            var road = {x:0, y:bridge.y + 1, width:bend ? bend.turn.x : c.Width, height:4};
            var arms = bend ? [road, bend.north] : [road];
            for(var i = 0; i < arms.length; ++i)
                this.PaveArm(c, tiles, arms[i]);
            if(bend)
                this.PaveTurn(c, tiles, bend.turn);
            this.PaveBridge(c, tiles, bridge);
            var causeway = this.PaveMoorsBasinCrossing(c, tiles, bridge);
            MapGen.Layout.Reservations.Apply(c);
            var bounds = bend ? {x:0, y:0, width:bend.turn.x + 7, height:bend.turn.y + 7} : road;
            c.AtlasLandmark = {kind:"moors_road", bounds:bounds, arms:arms, bridge:bridge,
                turn:bend ? bend.turn : null, causeway:causeway};
            return road;
        }
        var basinCrossing = this.PaveMoorsBasinCrossing(c, tiles, null);
        if(basinCrossing) {
            var second = this.PaveMoorsBasinCrossing(c, tiles, basinCrossing.bridge);
            MapGen.Layout.Reservations.Apply(c);
            c.AtlasLandmark = {kind:"moors_road", bounds:basinCrossing.arm, arms:[basinCrossing.arm],
                bridge:basinCrossing.bridge, causeway:second};
            return basinCrossing.arm;
        }
        var best = null;
        if(c.Profile.CompositionVariant === "village_crossroads" ||
            MapGen.Random.HashTile(c.Seed, 0, 0, 50737) % 2 === 0) {
            var junction = this.PaveMoorsJunction(c, tiles);
            if(junction)
                return junction;
        }
        if(MapGen.Random.HashTile(c.Seed, 0, 0, 50731) % 4 !== 0) {
            // A chamfered turn joins the north and west approaches. The
            // original atlas uses dedicated corner art, not rotated strips.
            for(var y = 8; y + 9 <= c.Height; y += 2) {
                for(var x = 8; x + 9 <= c.Width; x += 2) {
                    var west = {x:0, y:y + 3, width:x, height:4};
                    var north = {x:x + 3, y:0, width:4, height:y};
                    var turn = {x:x, y:y, width:7, height:7};
                    if(!this.DryFootprintFits(c, turn) || !this.DryFootprintFits(c, west) || !this.DryFootprintFits(c, north))
                        continue;
                    var distance = Math.abs(x + 3 - (start.x + objective.x) / 2) +
                        Math.abs(y + 3 - (start.y + objective.y) / 2);
                    var score = MapGen.Random.HashTile(c.Seed, x, y, 71731) / 4294967296 -
                        distance / Math.min(c.Width, c.Height);
                    if(!best || score > best.score)
                        best = {arms:[west, north], turn:turn, score:score, bounds:{x:0, y:0, width:x + 7, height:y + 7}};
                }
            }
        }
        if(!best) {
            for(var a = 0; a < 2; ++a) {
                var horizontal = a === 0;
                var breadth = horizontal ? c.Height : c.Width;
                var missionCenter = horizontal ? (start.y + objective.y) / 2 : (start.x + objective.x) / 2;
                for(var position = 3; position + 7 <= breadth; ++position) {
                    var rect = horizontal ? {x:0, y:position, width:c.Width, height:4} :
                        {x:position, y:0, width:4, height:c.Height};
                    if(!this.DryFootprintFits(c, rect))
                        continue;
                    var straight = MapGen.Random.HashTile(c.Seed, position, a, 71731) / 4294967296 -
                        Math.abs(position + 1.5 - missionCenter) / breadth;
                    if(!best || straight > best.score)
                        best = {arms:[rect], score:straight, bounds:rect};
                }
            }
        }
        if(!best)
            return null;
        for(var i = 0; i < best.arms.length; ++i)
            this.PaveArm(c, tiles, best.arms[i]);
        if(best.turn)
            this.PaveTurn(c, tiles, best.turn);
        MapGen.Layout.Reservations.Apply(c);
        c.AtlasLandmark = {kind:"moors_road", bounds:best.bounds, arms:best.arms, turn:best.turn || null};
        return best.bounds;
    },

    PaveMoorsJunction: function(c, tiles) {
        var start = c.Anchors.start, objective = c.Anchors.objective || start;
        var centerX = (start.x + objective.x) / 2, centerY = (start.y + objective.y) / 2;
        var best = null, bestScore = -Infinity;
        var preferCross = c.Profile.CompositionVariant === "village_crossroads" ||
            MapGen.Random.HashTile(c.Seed, 0, 0, 50743) % 2 === 0;
        for(var y = 8; y + 6 <= c.Height; ++y) {
            var street = {x:0, y:y, width:c.Width, height:3};
            if(!this.DryFootprintFits(c, street))
                continue;
            for(var x = 8; x + 11 <= c.Width; ++x) {
                var branch = {x:x, y:0, width:3, height:y};
                if(!this.DryFootprintFits(c, branch))
                    continue;
                var south = {x:x, y:y+3, width:3, height:c.Height-y-3};
                if(!preferCross || south.height < 8 || !this.DryFootprintFits(c, south))
                    south = null;
                var distance = Math.abs(x + 1 - centerX) / c.Width + Math.abs(y + 1 - centerY) / c.Height;
                var score = MapGen.Random.HashTile(c.Seed, x, y, 50741) / 4294967296 - distance + (south ? 3 : 0);
                if(score > bestScore) {
                    bestScore = score;
                    best = {street:street, branch:branch, south:south};
                }
            }
        }
        if(!best)
            return null;

        // Mapm55's narrow pavement uses separate east-west and north-south
        // kerbs. The two inner-corner tiles preserve the joins at the branch.
        var trunk = [264, 226, 304], spur = [244, 226, 246];
        var tx = best.branch.x, ty = best.street.y;
        var patterned = best.south && MapGen.Random.HashTile(c.Seed, 0, 0, 50747) % 2 === 0;
        for(var col = 0; col < c.Width; ++col)
            for(var row = 0; row < trunk.length; ++row)
                tiles[col][ty + row] = patterned && row === 1 && col % 2 ? 284 : trunk[row];
        for(var row = 0; row < ty; ++row)
            for(var col = 0; col < spur.length; ++col)
                tiles[tx + col][row] = patterned && col === 1 && row % 2 ? 245 : spur[col];
        tiles[tx][ty] = 265;
        tiles[tx + 1][ty] = 226;
        tiles[tx + 2][ty] = 266;
        if(best.south) {
            // Mapm54 adds the south branch with its own two inner corners.
            tiles[tx][ty+2] = 285;
            tiles[tx+1][ty+2] = 226;
            tiles[tx+2][ty+2] = 286;
            for(var col = 0; col < spur.length; ++col) {
                tiles[tx+col][ty+1] = 226;
                for(var row = ty+3; row < c.Height; ++row)
                    tiles[tx+col][row] = patterned && col === 1 && row % 2 ? 245 : spur[col];
            }
        }

        var reservations = MapGen.Layout.Reservations;
        reservations.Rect(c, {minX:0, maxX:c.Width - 1, minY:ty, maxY:ty + 2},
            reservations.CLEAR | reservations.DRY);
        reservations.Rect(c, {minX:tx, maxX:tx + 2, minY:0, maxY:ty - 1},
            reservations.CLEAR | reservations.DRY);
        if(best.south)
            reservations.Rect(c, {minX:tx, maxX:tx + 2, minY:ty+3, maxY:c.Height-1},
                reservations.CLEAR | reservations.DRY);
        reservations.Apply(c);
        var bounds = {x:0, y:0, width:c.Width, height:best.south ? c.Height : ty + 3};
        c.AtlasLandmark = {kind:"moors_junction", bounds:bounds, street:best.street, branch:best.branch,
            south:best.south};
        if(best.south && c.Profile.CompositionVariant === "village_crossroads")
            this.MoorsVillageHuts(c, tiles, tx, ty);
        return bounds;
    },

    MoorsVillageHuts: function(c, tiles, crossX, crossY) {
        var rows = [[240,241,242,243],[260,261,262,263],[280,281,282,283],
            [300,301,302,303],[320,321,322,323]];
        // The retail village uses this complete hut art without a door sprite.
        var solid = [].concat.apply([], rows), huts = [], self = this;
        var hash = MapGen.Random.HashTile(c.Seed, crossX, crossY, 50751);
        var count = (c.Width*c.Height >= 3800 ? 3 : 2) + (hash & 1);
        var R = MapGen.Layout.Reservations;
        for(var i = 0; i < count; ++i) {
            var quadrant = ((hash >>> 4) + i * 3) % 4;
            var wantedX = crossX + (quadrant & 1 ? 7 : -8);
            var wantedY = crossY + (quadrant & 2 ? 7 : -10);
            var fit = this.Fit(c, 4, 5, true, tiles, function(x,y) {
                var distance = Math.abs(x-wantedX) + Math.abs(y-wantedY);
                if(distance > 13 || x < 2 || y < 2 || x+5 >= c.Width || y+6 >= c.Height ||
                    !self.DryFootprintFits(c,{x:x-1,y:y-1,width:6,height:7}, R.CLEAR | R.ROUTE))
                    return -Infinity;
                return -distance;
            });
            if(!fit) continue;
            this.PaintAtlasPiece(c, tiles, fit, rows, solid);
            huts.push({kind:"moors_hut",bounds:fit});
        }
        if(huts.length) {
            R.Apply(c);
            c.AtlasLandmark.huts = huts;
        }
    },

    FindBridgeRoadBend: function(c, bridge) {
        var y = bridge.y - 2;
        if(y < 6)
            return null;
        var best = null, bestScore = -Infinity;
        for(var x = bridge.x + bridge.width + 4; x + 7 <= c.Width - 2; ++x) {
            var turn = {x:x, y:y, width:7, height:7};
            var north = {x:x + 3, y:0, width:4, height:y};
            if(!this.DryFootprintFits(c, turn) || !this.DryFootprintFits(c, north))
                continue;
            var score = MapGen.Random.HashTile(c.Seed, x, y, 71731) / 4294967296 -
                Math.abs(x + 3 - c.Width * 0.75) / c.Width;
            if(score > bestScore) {
                bestScore = score;
                best = {turn:turn, north:north};
            }
        }
        return best;
    },

    PaveArm: function(c, tiles, rect) {
        var horizontal = rect.height === 4;
        var strips = horizontal ? [[228, 226, 226, 230], [229, 226, 226, 231], [132, 226, 226, 230]] :
            [[212, 226, 226, 131], [192, 226, 226, 151], [232, 226, 226, 383]];
        var length = horizontal ? rect.width : rect.height;
        for(var along = 0; along < length; ++along) {
            var variant = MapGen.Random.HashTile(c.Seed, along, rect.x + rect.y, 32891);
            var strip = strips[variant % strips.length];
            for(var across = 0; across < strip.length; ++across) {
                var tx = rect.x + (horizontal ? along : across);
                var ty = rect.y + (horizontal ? across : along);
                tiles[tx][ty] = strip[across];
            }
        }
        var reservations = MapGen.Layout.Reservations;
        reservations.Rect(c, {minX:rect.x, minY:rect.y, maxX:rect.x + rect.width - 1,
            maxY:rect.y + rect.height - 1}, reservations.CLEAR | reservations.DRY);
    },

    PaveTurn: function(c, tiles, turn) {
        var rows = [
            [ -1,  -1, 167, 163, 226, 226, 152],
            [ -1,  -1, 187, 226, 226, 172, 188],
            [ -1, 171, 163, 226, 226, 168,  -1],
            [165, 163, 226, 226, 172, 188,  -1],
            [226, 226, 226, 172, 210,  -1,  -1],
            [226, 172, 184, 185,  -1,  -1,  -1],
            [230, 185,  -1,  -1,  -1,  -1,  -1]
        ];
        var reservations = MapGen.Layout.Reservations;
        for(var row = 0; row < rows.length; ++row) {
            for(var col = 0; col < rows[row].length; ++col) {
                if(rows[row][col] < 0)
                    continue;
                var x = turn.x + col, y = turn.y + row;
                tiles[x][y] = rows[row][col];
                reservations.Rect(c, {minX:x, minY:y, maxX:x, maxY:y}, reservations.CLEAR | reservations.DRY);
            }
        }
    },

    PaveMoorsBasinCrossing: function(c, tiles, main) {
        if(c.Profile.CompositionVariant !== "flooded_basin" || c.Width * c.Height < 2400)
            return null;
        var target = main ? c.Height * (main.y > c.Height * 0.5 ? 0.24 : 0.76) :
            (c.Anchors.start.y + (c.Anchors.objective || c.Anchors.start).y) / 2;
        var R = MapGen.Layout.Reservations, l = c.Layers;
        var best = null, topScore = -Infinity;
        // Other channels can occupy the same row. Fit the local span and
        // approaches instead of requiring an edge-to-edge dry carriageway.
        for(var y = 4; y + 9 < c.Height; ++y) {
            if(main && Math.abs(y - main.y) < 12)
                continue;
            for(var width = 6; width <= 8; width += 2) {
                for(var x = 6; x + width + 6 < c.Width; ++x) {
                    var north = 0, south = 0, channel = 0;
                    for(var wx = x + 1; wx < x + width - 1; ++wx) {
                        north += l.water[wx][y - 1] && l.water[wx][y - 2] ? 1 : 0;
                        south += l.water[wx][y + 6] && l.water[wx][y + 7] ? 1 : 0;
                        channel += l.water[wx][y + 2] ? 1 : 0;
                    }
                    if(Math.min(north, south, channel) < 2)
                        continue;
                    var hash = MapGen.Random.HashTile(c.Seed, x, y, 82733);
                    var apron = 3 + hash % 3;
                    var west = this.MoorsCausewayApproach(c, tiles, x - 1, y + 1, -1, apron);
                    var east = this.MoorsCausewayApproach(c, tiles, x + width, y + 1, 1, apron);
                    if(!west || !east)
                        continue;
                    var fits = true;
                    for(var dy = 0; dy < 6 && fits; ++dy)
                        for(var dx = 0; dx < width && fits; ++dx)
                            fits = tiles[x + dx][y + dy] < 0 && !l.occupied[x + dx][y + dy] &&
                                !R.IsHardTerrain(c, x + dx, y + dy) &&
                                !(R.At(c, x + dx, y + dy) & (R.FLOOR | R.DETAIL));
                    if(!fits)
                        continue;
                    var score = Math.min(north, south) - Math.abs(y - target) * 0.09 +
                        hash / 4294967296 - (west.fill + east.fill) * 0.10;
                    if(score > topScore) {
                        topScore = score;
                        best = {arm:{x:west.end, y:y + 1, width:east.end - west.end + 1, height:4},
                            bridge:{x:x, y:y, width:width, height:6}};
                    }
                }
            }
        }
        if(best) {
            this.PaveArm(c, tiles, best.arm);
            this.PaveBridge(c, tiles, best.bridge);
        }
        return best;
    },

    MoorsCausewayApproach: function(c, tiles, start, y, direction, apron) {
        var l = c.Layers, R = MapGen.Layout.Reservations;
        var dry = 0, fill = 0;
        for(var step = 0; step < apron + 9; ++step) {
            var x = start + step * direction;
            if(x < 1 || x >= c.Width - 1)
                return null;
            var wet = 0;
            for(var dy = 0; dy < 4; ++dy) {
                var row = y + dy, flags = R.At(c, x, row);
                if(tiles[x][row] >= 0 || l.occupied[x][row] || l.crossing[x][row] ||
                    R.IsHardTerrain(c, x, row) || flags & (R.FLOOR | R.DETAIL))
                    return null;
                if(l.water[x][row]) {
                    if(MapGen.Layers.Get(l.riverChannel, x, row, 0) === 2 || flags & R.ROUTE)
                        return null;
                    ++wet;
                }
            }
            fill += wet;
            dry = wet ? 0 : dry + 1;
            if(dry >= apron)
                return {end:x, fill:fill};
        }
        return null;
    },

    FindPavedBridge: function(c, missionY) {
        if(!c.Rivers.some(function(river) { return river.kind === "river"; }))
            return null;
        var l = c.Layers, reservations = MapGen.Layout.Reservations;
        var best = null, bestScore = -Infinity;
        for(var y = 4; y + 9 < c.Height; ++y) {
            var left = c.Width, right = -1;
            var clear = true;
            for(var row = y; clear && row < y + 6; ++row) {
                for(var col = 0; col < c.Width; ++col) {
                    var wet = l.water[col][row];
                    if(wet) {
                        left = Math.min(col, left);
                        right = Math.max(col, right);
                    }
                    if(row >= y + 1 && row <= y + 4 &&
                        (l.occupied[col][row] || reservations.IsHardTerrain(c, col, row) ||
                         (reservations.At(c, col, row) & (reservations.FLOOR | reservations.DETAIL)) ||
                         (!wet && l.crossing[col][row]))) {
                        clear = false;
                        break;
                    }
                }
            }
            if(!clear || right < left || right - left >= 8)
                continue;
            var width = right - left < 6 ? 6 : 8;
            for(var x = Math.max(4, right - width + 1); x <= Math.min(left, c.Width - width - 4); ++x) {
                var north = 0, south = 0;
                for(var i = x + 1; i < x + width - 1; ++i) {
                    north += l.water[i][y - 1] && l.water[i][y - 2] ? 1 : 0;
                    south += l.water[i][y + 6] && l.water[i][y + 7] ? 1 : 0;
                }
                if(north < 2 || south < 2)
                    continue;
                var endsClear = true;
                for(var j = x; j < x + width; ++j) {
                    if(l.occupied[j][y] || l.occupied[j][y + 5] ||
                        reservations.IsHardTerrain(c, j, y) || reservations.IsHardTerrain(c, j, y + 5) ||
                        ((reservations.At(c, j, y) | reservations.At(c, j, y + 5)) &
                            (reservations.FLOOR | reservations.DETAIL))) {
                        endsClear = false;
                        break;
                    }
                }
                if(!endsClear)
                    continue;
                var score = Math.min(north, south) / (width - 2) - Math.abs(y + 2 - missionY) * 0.055 +
                    MapGen.Random.HashTile(c.Seed, x, y, 82731) / 4294967296;
                if(score > bestScore) {
                    best = {x:x, y:y, width:width, height:6};
                    bestScore = score;
                }
            }
        }
        return best;
    },

    PaveBridge: function(c, tiles, bridge) {
        // The pavement stays level through the crossing. The raised masonry
        // rails and faces use the original atlas's solid collision.
        var broad = bridge.width === 8;
        var rows = broad ? [
            [360, 361, 362, 363, 363, 364, 361, 365],
            [380, 347, 381, 347, 347, 347, 381, 385],
            [226, 226, 226, 226, 226, 226, 226, 226],
            [249, 250, 250, 250, 250, 250, 250, 254],
            [269, 270, 271, 272, 273, 273, 273, 274],
            [289, 290, 291, 292, 293, 294, 295, 289]
        ] : [
            [360, 361, 362, 363, 364, 365],
            [380, 381, 381, 381, 381, 385],
            [226, 226, 226, 226, 226, 226],
            [249, 250, 250, 250, 250, 254],
            [269, 270, 271, 272, 273, 274],
            [289, 290, 291, 292, 293, 294]
        ];
        var solid = broad ? [255, 255, 0, 254, 255, 94] : [63, 63, 0, 62, 63, 30];
        var l = c.Layers;
        if(!l.atlasBridgeFlank)
            l.atlasBridgeFlank = MapGen.Layers.Create(c.Width, c.Height, 0);
        for(var row = 0; row < rows.length; ++row) {
            for(var col = 0; col < rows[row].length; ++col) {
                var x = bridge.x + col, y = bridge.y + row;
                var blocked = (solid[row] >> col) & 1;
                tiles[x][y] = rows[row][col];
                l.water[x][y] = 0;
                l.riverBank[x][y] = 0;
                l.crossing[x][y] = 0;
                l.blocked[x][y] = blocked;
                l.keepClear[x][y] = 1;
                if(blocked)
                    MapGen.Layers.ClaimCell(l.owner, x, y, MapGen.Layers.Owner.CLIFF);
                if(row === 2)
                    l.path[x][y] = 1;
            }
        }
        for(var side = 0; side < 2; ++side) {
            var edge = bridge.y + (side ? 6 : -2);
            for(var depth = edge; depth <= edge + 1; ++depth) {
                for(var px = bridge.x; px < bridge.x + bridge.width; ++px) {
                    if(!l.water[px][depth])
                        continue;
                    l.atlasBridgeFlank[px][depth] = 1;
                    l.keepClear[px][depth] = 1;
                    l.crossing[px][depth] = 0;
                }
            }
        }
    },

    GalleryRecessCellFits: function(c, x, y) {
        var layers = c.Layers, r = MapGen.Layout.Reservations, get = MapGen.Layers.Get;
        return y >= 1 && y < c.Height - 1 && !r.IsWater(c, x, y) && !r.IsHardTerrain(c, x, y) &&
            !(r.At(c, x, y) & (r.CLEAR | r.BUFFER | r.FLOOR | r.DETAIL | r.DRY)) &&
            !get(layers.occupied, x, y, 0) && !get(layers.path, x, y, 0) &&
            !get(layers.keepClear, x, y, 0) && !get(layers.outcrop, x, y, 0);
    },

    GalleryRecess: function(c, gallery, north, pool) {
        var layers = c.Layers, get = MapGen.Layers.Get;
        var minX = Math.max(1, gallery.x - 3);
        var maxX = Math.min(c.Width - 2, gallery.x + gallery.width + 2);
        var edge = north ? gallery.y - 1 : gallery.y + gallery.height;
        var depth = pool ? Math.min(12, Math.max(5, Math.floor(c.Height * 0.17))) :
            Math.min(16, Math.max(9, Math.floor(c.Height * 0.29)));
        var candidates = MapGen.Layers.Create(c.Width, c.Height, 0);
        for(var x = minX; x <= maxX; ++x) {
            var noise = MapGen.Terrain.Cover.ValueNoise(c, x, edge, 7, 39713);
            var reach = Math.floor(depth * (0.65 + noise * 0.55));
            for(var d = 0; d < reach; ++d) {
                var y = edge + (north ? -d : d);
                if(!this.GalleryRecessCellFits(c, x, y))
                    continue;
                candidates[x][y] = 1;
            }
        }
        // Keep the largest connected recess that actually reaches the gallery.
        var best = [], dx = [1, -1, 0, 0], dy = [0, 0, 1, -1];
        for(var col = gallery.x; col < gallery.x + gallery.width; ++col) {
            if(!get(candidates, col, edge, 0))
                continue;
            var cells = [{x:col, y:edge}];
            candidates[col][edge] = 0;
            for(var i = 0; i < cells.length; ++i) {
                var point = cells[i];
                for(var side = 0; side < 4; ++side) {
                    var nx = point.x + dx[side], ny = point.y + dy[side];
                    if(!get(candidates, nx, ny, 0))
                        continue;
                    candidates[nx][ny] = 0;
                    cells.push({x:nx, y:ny});
                }
            }
            if(cells.length > best.length)
                best = cells;
        }
        if(best.length < 36)
            return null;
        if(!pool && !layers.chasm)
            layers.chasm = MapGen.Layers.Create(c.Width, c.Height, 0);
        var left = c.Width, right = 0, top = c.Height, bottom = 0;
        for(var j = 0; j < best.length; ++j) {
            var cell = best[j];
            if(pool) {
                layers.water[cell.x][cell.y] = 1;
                layers.blocked[cell.x][cell.y] = 0;
                MapGen.Layers.ClaimCell(layers.owner, cell.x, cell.y, MapGen.Layers.Owner.WATER);
            } else {
                layers.chasm[cell.x][cell.y] = 1;
                layers.blocked[cell.x][cell.y] = 1;
                MapGen.Layers.ClaimCell(layers.owner, cell.x, cell.y, MapGen.Layers.Owner.CLIFF);
            }
            left = Math.min(left, cell.x);
            right = Math.max(right, cell.x);
            top = Math.min(top, cell.y);
            bottom = Math.max(bottom, cell.y);
        }
        return {x:left, y:top, width:right - left + 1, height:bottom - top + 1};
    },

    AlienGallery: function(c, tiles) {
        var hash = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 27531);
        var basin = hash % 3 === 0 || c.Height > c.Width * 1.4;
        var landmarks = this;
        var scoreSite = function(x, y, width, height) {
            var north = 0, south = 0;
            for(var col = x + 1; col < x + width - 1; col += 3) {
                for(var depth = 1; depth <= 8; depth += 2) {
                    if(landmarks.GalleryRecessCellFits(c, col, y - depth))
                        ++north;
                    if(landmarks.GalleryRecessCellFits(c, col, y + height - 1 + depth))
                        ++south;
                }
            }
            var room = basin ? Math.max(north, south) : Math.min(north, south) * 2 + Math.max(north, south) / 2;
            return 16 * room / width;
        };
        var length = Math.min(c.Width - 6, Math.floor(c.Width * 0.8));
        var rect = this.Fit(c, length, 5, false, tiles, scoreSite) ||
            this.Fit(c, Math.max(9, Math.floor(length * 0.66)), 5, false, tiles, scoreSite) ||
            this.Fit(c, 9, 5, false, tiles, scoreSite);
        if(!rect)
            return false;
        // The campaign gallery uses repeating panels between its rails.
        var left = [246, 266, 266, 266, 286];
        var right = [248, 268, 268, 268, 288];
        var panels = [[247, 236, 321, 140, 287], [247, 52, 274, 83, 287],
            [247, 237, 274, 83, 287], [247, 238, 315, 144, 287]];
        var rows = [];
        for(var y = 0; y < rect.height; ++y) {
            var row = [left[y]];
            for(var x = 1; x < rect.width - 1; ++x)
                row.push(panels[(x - 1) % panels.length][y]);
            row.push(right[y]);
            rows.push(row);
        }
        this.PaintAtlasPiece(c, tiles, rect, rows, []);
        MapGen.Layout.Reservations.Apply(c);
        var chasms = [], pool = null;
        if(basin) {
            var northBank = rect.y >= (c.Height - rect.height) / 2;
            pool = this.GalleryRecess(c, rect, northBank, true) ||
                this.GalleryRecess(c, rect, !northBank, true);
            if(pool)
                MapGen.Terrain.RefreshDerivedLayers(c);
        } else {
            var north = this.GalleryRecess(c, rect, true, false);
            var south = this.GalleryRecess(c, rect, false, false);
            if(north)
                chasms.push(north);
            if(south)
                chasms.push(south);
        }
        c.AtlasLandmark = {kind:"alien_gallery", bounds:rect, chasms:chasms, pool:pool};
        return true;
    },

    Build: function(c) {
        var key = c.Profile.AtlasLandmark;
        if(!key || c.AtlasLandmark || MapGen.Context.IsMultiplayer(c))
            return;
        var tiles = key === "purple_chasm" ? null : MapGen.Layers.Create(c.Width, c.Height, -1);
        var rect;
        if(key === "red_ridge") {
            rect = this.Ridge(c, tiles, {left:85, right:84, middle:[80, 81, 82, 83], height:7});
        } else if(key === "winter") {
            if(MapGen.Random.HashTile(c.Seed, 0, 0, 7127) % 2 === 0)
                rect = this.SnowPitch(c, tiles);
            key = rect ? "snow_pitch" : "snow_ridge";
            if(!rect)
                rect = this.Ridge(c, tiles, {left:120, right:124, middle:[121, 122, 123], height:6});
        } else if(key === "purple_chasm") {
            rect = this.Chasm(c);
        } else if(key === "moors_road") {
            rect = this.PavedRoad(c, tiles);
        } else if(key === "facility_front") {
            var compound = this.FacilityCompound(c, tiles, false);
            if(compound) {
                if(c.Width * c.Height >= 2800)
                    compound.annex = this.FacilityCompound(c, tiles, true);
                c.AtlasLandmark = compound;
                c.Layers.landmarkTiles = tiles;
                return;
            }
            rect = this.WallBand(c, tiles, {left:[45, 65, 85], right:[47, 67, 87],
                middle:[[46, 9, 86], [46, 9, 86], [46, 273, 293], [46, 9, 86]]});
        } else if(key === "industrial_platforms") {
            if(this.IndustrialPlatforms(c, tiles))
                c.Layers.landmarkTiles = tiles;
            return;
        } else if(key === "alien_gallery") {
            if(this.AlienGallery(c, tiles))
                c.Layers.landmarkTiles = tiles;
            return;
        } else if(key === "sandstone_front") {
            rect = this.WallBand(c, tiles, {left:[349, 352, 373, 392], right:[350, 353, 372, 393],
                middle:[[349, 353, 373, 392], [350, 352, 372, 392]]});
            var trench = this.DesertTrench(c, tiles);
            if(rect || trench) {
                c.Layers.landmarkTiles = tiles;
                c.AtlasLandmark = {kind:key, bounds:rect, trench:trench};
            }
            return;
        }
        if(rect) {
            c.Layers.landmarkTiles = tiles;
            if(key !== "moors_road")
                c.AtlasLandmark = {kind:key, bounds:rect};
            if(key === "red_ridge")
                this.DesertRockFormations(c, tiles);
        }
    },

    BuildBeforeSites: function(c) {
        var key = c.Profile.AtlasLandmark;
        if((key !== "industrial_platforms" && key !== "purple_chasm" && key !== "red_ridge" &&
            key !== "facility_front") ||
            MapGen.Context.IsMultiplayer(c))
            return;
        var tiles = MapGen.Layers.Create(c.Width, c.Height, -1);
        if(key === "purple_chasm")
            this.ChasmCrossing(c, tiles);
        else if(key === "red_ridge") {
            var road = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 3911) % 3 === 0;
            var compound = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 87139) % 4 < 2;
            if((compound && this.DesertCompound(c, tiles)) ||
                (road && this.DesertRoad(c, tiles)) || this.DesertEscarpment(c, tiles) ||
                this.DesertRoad(c, tiles)) {
                this.DesertRockFormations(c, tiles);
                this.DesertRoadsideBunkers(c, tiles);
                c.Layers.landmarkTiles = tiles;
            }
        } else if(key === "facility_front") {
            var galleryFirst = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 42147) % 2 === 0;
            var baysFirst = MapGen.Random.HashTile(c.Seed,c.Width,c.Height,42169) % 3 === 0;
            if((baysFirst && this.FacilityServiceBays(c,tiles)) ||
                (galleryFirst && this.FacilityGalleries(c, tiles)) || this.FacilityHalls(c, tiles)) {
                this.FacilityRockRidges(c, tiles);
                this.FacilityCheckpoint(c, tiles);
                this.FacilityPipeRacks(c, tiles);
                c.Layers.landmarkTiles = tiles;
            }
        } else if(this.IndustrialFacility(c, tiles))
            c.Layers.landmarkTiles = tiles;
    }
};
