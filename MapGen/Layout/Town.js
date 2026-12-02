var MapGen = MapGen || {};
MapGen.Layout = MapGen.Layout || {};

MapGen.Layout.Town = {
    // Four-wide road section and curb turns observed in CF2 Moors.
    junctions: {
        NESW:[[21, 1, 40, 22], [100, 40, 81, 80], [40, 40, 100, 40], [41, 81, 40, 42]],
        NEW:[[21, 82, 2, 22], [80, 40, 80, 40], [40, 40, 40, 40], [60, 60, 60, 60]],
        ESW:[[20, 20, 20, 20], [80, 40, 80, 40], [40, 40, 40, 40], [41, 81, 40, 42]],
        NES:[[0, 1, 40, 22], [0, 40, 40, 80], [0, 1, 100, 40], [0, 40, 40, 42]],
        NSW:[[21, 1, 40, 3], [100, 40, 40, 3], [40, 1, 40, 3], [41, 40, 40, 3]],
        NE:[[0, 1, 2, 22], [0, 2, 80, 40], [0, 40, 40, 40], [140, 60, 60, 60]],
        NW:[[21, 1, 2, 3], [40, 80, 2, 3], [40, 40, 40, 3], [60, 60, 60, 141]],
        ES:[[120, 20, 20, 20], [0, 40, 80, 40], [0, 40, 40, 40], [0, 1, 2, 42]],
        SW:[[20, 20, 20, 121], [40, 80, 40, 3], [2, 40, 2, 3], [41, 1, 2, 3]]
    },
    facades: [
        {roof:25, texture:28, top:[4, 5, 6], sides:[24, 26],
            front:[[44, 45, 46], [64, 54, 66], [84, 85, 86]], story:[64, 65, 66],
            windows:[54, 55], entrance:[[259], [269], [289]]},
        {roof:87, texture:147, top:[104, 105, 106], sides:[124, 126],
            front:[[144, 145, 146], [164, 165, 166], [184, 185, 186]], story:[164, 167, 166],
            windows:[112, 113], entrance:[[309, 310], [327, 328], [347, 348]]}
    ],

    StreetStarts: function(c, length, salt) {
        var starts = [];
        for(var at = 1 + MapGen.Random.HashTile(c.Seed, length, 0, salt) % 4; at + 3 < length;
            at += 13 + MapGen.Random.HashTile(c.Seed, length, at, salt) % 5)
            starts.push(at);
        return starts;
    },

    Lanes: function(length, starts) {
        var lanes = new Int8Array(length);
        for(var i = 0; i < length; ++i)
            lanes[i] = -1;
        for(var s = 0; s < starts.length; ++s)
            for(var lane = 0; lane < 4; ++lane)
                lanes[starts[s] + lane] = lane;
        return lanes;
    },

    Reserve: function(c, x, y) {
        var r = MapGen.Layout.Reservations;
        r.Rect(c, {minX:x, minY:y, maxX:x, maxY:y}, r.CLEAR | r.DRY);
    },

    StreetGaps: function(c, columns, rows, bands) {
        var spacing = MapGen.Random.HashTile(c.Seed, c.Width, c.Height, 52847) % 2;
        return rows.map(function(y, row) {
            if(rows.length < 2 || (row + spacing) % 2 === 0)
                return null;
            var candidates = [];
            for(var i = 0; i + 1 < columns.length; ++i) {
                var left = columns[i], right = columns[i + 1];
                // Both sides can still reach an uninterrupted neighboring cross street.
                var neighbor = (row > 0 && bands[row].indexOf(left) >= 0 && bands[row].indexOf(right) >= 0) ||
                    (row + 1 < rows.length && bands[row + 1].indexOf(left) >= 0 && bands[row + 1].indexOf(right) >= 0);
                if(neighbor)
                    candidates.push({left:left, right:right});
            }
            if(!candidates.length)
                return null;
            return candidates[MapGen.Random.HashTile(c.Seed, y, row, 38673) % candidates.length];
        });
    },

    Crosswalks: function(c, columns, rows, gaps) {
        var crossings = [];
        var bounds = [-4].concat(columns, [c.Width]);
        for(var row = 0; row < rows.length; ++row) {
            for(var i = 0; i + 1 < bounds.length; ++i) {
                var left = bounds[i], right = bounds[i + 1];
                var gap = gaps[row];
                if(right - left < 10 || (gap && left === gap.left && right === gap.right))
                    continue;
                var hash = MapGen.Random.HashTile(c.Seed, left + 4, rows[row], 97379);
                if(hash % 3 !== 0)
                    crossings.push({x:left + 7 + ((hash >>> 5) % (right - left - 9)), y:rows[row]});
            }
        }
        return crossings;
    },

    ReserveStreets: function(c, bandColumns, rows, gaps, crosswalks, tiles) {
        var r = MapGen.Layout.Reservations;
        var marked = {};
        for(var i = 0; i < crosswalks.length; ++i)
            marked[crosswalks[i].y * c.Width + crosswalks[i].x] = true;
        var horizontalLanes = this.Lanes(c.Height, rows);
        var verticalLanes = bandColumns.map(function(starts) {
            return MapGen.Layout.Town.Lanes(c.Width, starts);
        });
        var band = 0, intersections = [];
        for(var y = 0; y < c.Height; ++y) {
            var horizontal = horizontalLanes[y];
            var gap = horizontal >= 0 && gaps[band];
            for(var x = 0; x < c.Width; ++x) {
                var north = verticalLanes[band][x];
                var south = horizontal >= 0 ? verticalLanes[band + 1][x] : -1;
                var vertical = Math.max(north, south);
                if(horizontal < 0 && vertical < 0)
                    continue;
                if(gap && x >= gap.left + 4 && x < gap.right)
                    continue;
                var arms = null;
                if(horizontal >= 0 && vertical >= 0) {
                    var origin = x - vertical;
                    arms = (north >= 0 ? "N" : "") + (!gap || origin !== gap.left ? "E" : "") +
                        (south >= 0 ? "S" : "") + (!gap || origin !== gap.right ? "W" : "");
                    if(!horizontal && !vertical)
                        intersections.push({x:x + 1, y:y + 1, arms:arms});
                }
                if(r.IsWater(c, x, y) || r.IsHardTerrain(c, x, y) ||
                    MapGen.Layers.Get(c.Layers.occupied, x, y, 0) ||
                    (r.At(c, x, y) & (r.FLOOR | r.DETAIL)))
                    continue;
                if(arms)
                    tiles[x][y] = this.junctions[arms][horizontal][vertical];
                else if(horizontal >= 0) {
                    var zebra = marked[(y - horizontal) * c.Width + x];
                    tiles[x][y] = horizontal === 0 ? 20 : horizontal === 3 ? 60 :
                        zebra ? 101 : horizontal === 1 && x % 2 === 0 ? 80 : 40;
                }
                else
                    tiles[x][y] = vertical === 0 ? 0 : vertical === 3 ? 3 :
                        vertical === 1 && y % 2 === 0 ? 1 : vertical === 2 ? 2 : 40;
                this.Reserve(c, x, y);
            }
            if(horizontal === 3)
                ++band;
        }
        return intersections;
    },

    FitBlock: function(c, x0, y0, x1, y1, frontage) {
        var width = x1 - x0 + 1;
        var height = y1 - y0 + 1;
        if(width < 6 || height < 8)
            return null;
        var r = MapGen.Layout.Reservations;
        var occupied = c.Layers.occupied;
        var midX = Math.floor((x0 + x1) / 2);
        var frontY = y1 - frontage + 1;
        var midY = Math.floor((y0 + frontY) / 2);
        var doors = [{x:x0, y:midY}, {x:x1, y:midY}];
        var walls = [];
        for(var y = y0; y <= y1; ++y) {
            for(var x = x0; x <= x1; ++x) {
                var flags = r.At(c, x, y);
                if(r.IsWater(c, x, y) || r.IsHardTerrain(c, x, y) ||
                    MapGen.Layers.Get(occupied, x, y, 0) || (flags & (r.FLOOR | r.DETAIL)))
                    return null;
                var vertical = x === x0 || x === x1;
                var reserved = flags & (r.CLEAR | r.BUFFER);
                if(y >= frontY && reserved)
                    return null;
                var door = vertical && Math.abs(y - midY) <= 1;
                if((vertical || y === y0 || y >= frontY) && !door && !reserved)
                    walls.push({x:x, y:y});
            }
        }
        if(walls.length < frontage * width + (width + 2 * (height - frontage - 1) - 6) * 0.72)
            return null;
        return {minX:x0, minY:y0, maxX:x1, maxY:y1, doors:doors,
            floorPoint:{x:midX, y:midY}, frontY:frontY, walls:walls};
    },

    FitLot: function(c, x0, y0, x1, y1) {
        var width = x1 - x0 + 1;
        var setbacks = [[0, 0], [1, 1], [0, 2], [2, 0],
            [0, Math.floor(width / 3)], [Math.floor(width / 3), 0]];
        for(var front = y1; front >= y1 - 4 && front - y0 >= 7; --front) {
            for(var inset = 0; inset < setbacks.length; ++inset) {
                var left = x0 + setbacks[inset][0], right = x1 - setbacks[inset][1];
                var taller = front - y0 >= 12 && right - left >= 8;
                var block = taller && this.FitBlock(c, left, y0, right, front, 5);
                block = block || this.FitBlock(c, left, y0, right, front, 3);
                if(block)
                    return block;
            }
        }
        return null;
    },

    PaintBlock: function(c, block, tiles) {
        var layers = c.Layers;
        var x0 = block.minX, x1 = block.maxX;
        var y0 = block.minY, y1 = block.maxY;
        // The light and dark building families use separate atlas rows
        // for north caps, side rails and south fascia.
        var dark = MapGen.Random.HashTile(c.Seed, x0, y0, 9821) % 3 === 0;
        var art = this.facades[dark ? 1 : 0];
        var frontY = block.frontY;
        var entranceWidth = art.entrance[0].length;
        var entranceX = Math.floor((x0 + x1 - entranceWidth + 1) / 2);
        for(var i = 0; i < block.walls.length; ++i) {
            var wall = block.walls[i];
            var side = wall.x === x0 ? 0 : wall.x === x1 ? 2 : 1;
            var tile;
            if(wall.y < frontY) {
                tile = wall.y === y0 ? art.top[side] : art.sides[side === 0 ? 0 : 1];
            } else {
                var panel = wall.y - frontY;
                tile = wall.y === y1 ? art.front[2][side] : panel === 0 ? art.front[0][side] :
                    panel % 2 === 0 ? art.story[side] : art.front[1][side];
                if(panel % 2 && side === 1 && (wall.x - x0) % 4 !== 0)
                    tile = art.windows[(wall.x - x0) % 2];
                if(wall.y >= y1 - 2 && wall.x >= entranceX && wall.x < entranceX + entranceWidth)
                    tile = art.entrance[wall.y - y1 + 2][wall.x - entranceX];
            }
            layers.roomWall[wall.x][wall.y] = 1;
            layers.blocked[wall.x][wall.y] = 1;
            tiles[wall.x][wall.y] = tile;
        }
        for(var y = y0; y <= y1; ++y) {
            for(var x = x0; x <= x1; ++x) {
                if(layers.roomWall[x][y])
                    continue;
                var fleck = MapGen.Random.HashTile(c.Seed, x, y, 9727) % 11 === 0;
                tiles[x][y] = fleck ? art.texture : art.roof;
                this.Reserve(c, x, y);
            }
        }
        if(!dark && x1 - x0 >= 7 && frontY - y0 >= 5) {
            // Complete 2×2 rooftop vent, as used on the light roofs.
            tiles[x0 + 2][y0 + 2] = 14;
            tiles[x0 + 3][y0 + 2] = 16;
            tiles[x0 + 2][y0 + 3] = 34;
            tiles[x0 + 3][y0 + 3] = 36;
        }
        block.wallCount = block.walls.length;
        delete block.walls;
    },

    Build: function(c) {
        if(!c.Profile.TownBlocks || MapGen.Context.IsMultiplayer(c))
            return;
        var columns = this.StreetStarts(c, c.Width, 5632);
        var rows = this.StreetStarts(c, c.Height, 6577);
        var bandColumns = [];
        for(var band = 0; band <= rows.length; ++band) {
            // End some side streets at a T junction. Stagger the breaks so
            // adjacent blocks can merge without losing alternate routes.
            bandColumns.push(columns.filter(function(x, index) {
                return band === 0 || band === rows.length || index === 0 || index === columns.length - 1 ||
                    (band + index) % 2 !== 0 || MapGen.Random.HashTile(c.Seed, x, band, 4862) % 3 === 0;
            }));
        }
        var tiles = MapGen.Layers.Create(c.Width, c.Height, -1);
        c.Layers.townTiles = tiles;
        c.Layers.roomWall = MapGen.Layers.Create(c.Width, c.Height, 0);
        var gaps = this.StreetGaps(c, columns, rows, bandColumns);
        var crosswalks = this.Crosswalks(c, columns, rows, gaps);
        var intersections = this.ReserveStreets(c, bandColumns, rows, gaps, crosswalks, tiles);

        var blocks = [];
        var boundsY = [-4].concat(rows, [c.Height]);
        var merged = [];
        for(var row = 0; row < gaps.length; ++row) {
            var gap = gaps[row];
            if(!gap || bandColumns[row].indexOf(gap.left) < 0 || bandColumns[row + 1].indexOf(gap.left) < 0 ||
                bandColumns[row].indexOf(gap.right) < 0 || bandColumns[row + 1].indexOf(gap.right) < 0)
                continue;
            var joined = this.FitLot(c, gap.left + 4, boundsY[row] + 4, gap.right - 1, boundsY[row + 2] - 1);
            if(!joined || joined.maxY < rows[row] + 4)
                continue;
            this.PaintBlock(c, joined, tiles);
            blocks.push(joined);
            merged[row] = {left:gap.left, right:gap.right};
        }
        for(var y = 1; y < boundsY.length; ++y) {
            var boundsX = [-4].concat(bandColumns[y - 1], [c.Width]);
            for(var x = 1; x < boundsX.length; ++x) {
                var joinedBelow = merged[y - 1], joinedAbove = merged[y - 2];
                if((joinedBelow && joinedBelow.left === boundsX[x - 1] && joinedBelow.right === boundsX[x]) ||
                    (joinedAbove && joinedAbove.left === boundsX[x - 1] && joinedAbove.right === boundsX[x]))
                    continue;
                var x0 = boundsX[x - 1] + 4;
                var y0 = boundsY[y - 1] + 4;
                var x1 = boundsX[x] - 1;
                var y1 = boundsY[y] - 1;
                var block = this.FitLot(c, x0, y0, x1, y1);
                if(block) {
                    this.PaintBlock(c, block, tiles);
                    blocks.push(block);
                }
            }
        }
        MapGen.Layout.Reservations.Apply(c);
        c.RouteRooms = blocks;
        c.TownPlan = {columns:columns, rows:rows, bandColumns:bandColumns, blocks:blocks.length,
            intersections:intersections, gaps:gaps, crosswalks:crosswalks, mergedBlocks:merged.filter(Boolean).length,
            tallFacades:blocks.filter(function(block) { return block.maxY - block.frontY >= 4; }).length};
    }
};
