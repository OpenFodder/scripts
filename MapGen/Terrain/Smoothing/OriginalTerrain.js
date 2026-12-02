var MapGen = MapGen || {};

// Keep the authored terrain plan and infer its tile joins from the matching
// original atlas. Each candidate group has one collision role.
MapGen.OriginalTerrain = {
    DryShoreSide: function(layers, x, y) {
        var get = MapGen.Layers.Get;
        return !get(layers.water, x, y, 1) && !get(layers.crossing, x, y, 0);
    },

    WaterNearby: function(water, x, y, radius) {
        var get = MapGen.Layers.Get;
        for(var dy = -radius; dy <= radius; ++dy) {
            var span = radius - Math.abs(dy);
            for(var dx = -span; dx <= span; ++dx)
                if(get(water, x + dx, y + dy, 0))
                    return true;
        }
        return false;
    },

    CanopyFront: function(c, canopy) {
        var tiles = MapGen.Layers.Create(c.Width, c.Height, -1);
        var layers = c.Layers;
        var get = MapGen.Layers.Get;
        for(var y = 2; y < c.Height - 1; ++y) {
            var run = 0;
            for(var x = 0; x <= c.Width; ++x) {
                var front = x < c.Width && get(layers.blocked, x, y, 0) &&
                    get(layers.blocked, x, y - 1, 0) && get(layers.blocked, x, y - 2, 0) &&
                    !get(layers.blocked, x, y + 1, 0) && !get(layers.water, x, y + 1, 0);
                for(var row = 0; front && row < 3; ++row) {
                    var cy = y - row;
                    front = !get(layers.occupied, x, cy, 0) && !get(layers.water, x, cy, 0) &&
                        !get(layers.structureGround, x, cy, 0) && !get(layers.outcrop, x, cy, 0) &&
                        get(tiles, x, cy, -1) < 0;
                }
                if(front) {
                    ++run;
                    continue;
                }
                if(run >= 3) {
                    for(var col = x - run; col < x; ++col)
                        for(var part = 0; part < 3; ++part)
                            tiles[col][y - 2 + part] = canopy[part][(col - x + run) % 3];
                }
                run = 0;
            }
        }
        return tiles;
    },

    Apply: function(c, tiles, rules, catalog) {
        var width = c.Width;
        var height = c.Height;
        var size = width * height;
        var tileCount = rules.tiles.length;
        var roleCount = rules.groups.length;
        var kinds = MapGen.OriginalTerrainRoles;
        var roles = new Int8Array(size);
        var selected = new Int16Array(size);
        var layers = c.Layers;
        var get = MapGen.Layers.Get;
        var groups = rules.groups;
        var canopyRepeat = catalog.canopyRepeatPenalty;
        var repeatIndex = canopyRepeat ? rules.tiles.indexOf(canopyRepeat.tile) : -1;
        var road = groups[kinds.road].length && (catalog.roadChance === undefined ||
            MapGen.Random.HashTile(c.Seed, 0, 0, 8263) / 4294967296 < catalog.roadChance);
        var material = catalog.secondaryGround;
        var groundPalettes = catalog.groundPalettes;
        var groundPalette = groundPalettes &&
            groundPalettes[MapGen.Random.HashTile(c.Seed, 0, 0, 34107) % groundPalettes.length];
        var materialMask = new Uint8Array(size);
        if(material) {
            for(var m = 0; m < size; ++m) {
                var mx = m % width, my = Math.floor(m / width);
                if(MapGen.Terrain.Cover.ValueNoise(c, mx, my, material.scale, 19737) > material.threshold &&
                    (!material.waterRadius || this.WaterNearby(layers.water, mx, my, material.waterRadius)))
                    materialMask[m] = 1;
            }
        }
        var tileIndices = {};
        var authored = layers.townTiles || layers.landmarkTiles;
        var canopy = catalog.canopyFront ? this.CanopyFront(c, catalog.canopyFront) : null;
        if(authored || canopy)
            for(var t = 0; t < tileCount; ++t)
                tileIndices[rules.tiles[t]] = t;

        for(var y = 0; y < height; ++y) {
            for(var x = 0; x < width; ++x) {
                var i = y * width + x;
                selected[i] = -1;
                var type = MapGen.Render.ClassifyTile(c, x, y);
                var roomWall = get(layers.roomWall, x, y, 0);
                var room = get(layers.roomFloor, x, y, 0);
                var authoredTile = get(authored, x, y, -1);
                if(authoredTile < 0)
                    authoredTile = get(canopy, x, y, -1);
                var occupied = authoredTile >= 0 ? get(layers.occupied, x, y, 0) : 0;
                if(authoredTile >= 0 && type !== "crossing" && type !== "water" &&
                    (!roomWall || !MapGen.Validate.OccupiedBlocksRoute(occupied))) {
                    tiles[x][y] = authoredTile;
                    selected[i] = tileIndices[authoredTile] === undefined ? -1 : tileIndices[authoredTile];
                    roles[i] = -1;
                    continue;
                }
                var bridgeFlank = get(layers.atlasBridgeFlank, x, y, 0);
                // Moors originals use mixed bank tiles along the main river.
                // Keep dedicated bridge flanks open for the atlas crossing.
                var riverBody = !catalog.shoreOnMainRiver && type !== "crossing" && get(layers.water, x, y, 0) &&
                    get(layers.riverChannel, x, y, 0) === 2;
                var shoreline = !bridgeFlank && !riverBody && type === "water" && groups[kinds.shore].length &&
                    (this.DryShoreSide(layers, x - 1, y) || this.DryShoreSide(layers, x + 1, y) ||
                     this.DryShoreSide(layers, x, y - 1) || this.DryShoreSide(layers, x, y + 1));
                var secondary = type === "grass" && materialMask[i];
                var secondaryEdge = secondary && groups[kinds.secondaryEdge].length &&
                    ((x > 0 && !materialMask[i - 1]) || (x < width - 1 && !materialMask[i + 1]) ||
                     (y > 0 && !materialMask[i - width]) || (y < height - 1 && !materialMask[i + width]));
                var pit = get(layers.chasm, x, y, 0);
                var pitNeighbors = layers.chasm ? get(layers.chasm, x - 1, y, 0) +
                    get(layers.chasm, x + 1, y, 0) + get(layers.chasm, x, y - 1, 0) +
                    get(layers.chasm, x, y + 1, 0) : 0;
                var pitEdge = pit && pitNeighbors < 4;
                var pitFace = pit && !pitEdge && groups[kinds.pitFace].length &&
                    (!get(layers.chasm, x, y - 2, 0) || !get(layers.chasm, x, y - 3, 0));
                var exposedCover = (catalog.coverBoundaryWall || groups[kinds.solidEdge].length) &&
                    type === "tree" &&
                    (!get(layers.blocked, x - 1, y, 1) || !get(layers.blocked, x + 1, y, 1) ||
                     !get(layers.blocked, x, y - 1, 1) || !get(layers.blocked, x, y + 1, 1));
                var canopyFoot = catalog.canopyApron && type === "grass" && groups[kinds.canopyFoot].length &&
                    get(layers.blocked, x, y - 1, 0) && !get(layers.water, x, y - 1, 0) &&
                    (get(layers.blocked, x - 1, y - 1, 0) || get(layers.blocked, x + 1, y - 1, 0)) &&
                    !get(layers.keepClear, x, y, 0) && !get(layers.path, x, y, 0);
                roles[i] = bridgeFlank || riverBody ? kinds.water :
                    pitEdge ? kinds.pitEdge :
                    pitFace ? kinds.pitFace :
                    pit ? kinds.pit :
                    type === "featureGround" || type === "crossing" ||
                    get(layers.structureGround, x, y, 0) ? -1 :
                    shoreline ? (materialMask[i] && groups[kinds.secondaryShore].length ?
                        kinds.secondaryShore : kinds.shore) :
                    type === "water" ? (groups[kinds.water].length ? kinds.water : -1) :
                    roomWall && groups[kinds.wall].length ? kinds.wall :
                    exposedCover && groups[kinds.solidEdge].length ? kinds.solidEdge :
                    exposedCover && catalog.coverBoundaryWall ? kinds.wall :
                    type === "tree" || roomWall ? (groups[kinds.cover].length ? kinds.cover : -1) :
                    canopyFoot ? kinds.canopyFoot :
                    room && groups[kinds.room].length ? kinds.room :
                    !layers.townTiles && road && get(layers.path, x, y, 0) ? kinds.road :
                    pitNeighbors && !pit && groups[kinds.pitApron].length ? kinds.pitApron :
                    secondaryEdge ? kinds.secondaryEdge :
                    secondary ? kinds.secondary :
                    kinds.ground;
            }
        }

        var neighbors = new Int32Array(4);
        var shoreCandidates = catalog.shoreTilesOnly ? groups[kinds.shore] :
            groups[kinds.shore].concat(groups[kinds.water]);
        var secondaryShoreCandidates = groups[kinds.secondaryShore].concat(shoreCandidates);
        var ledgeCandidates = groups[kinds.pitEdge].concat(groups[kinds.pit]);
        var apronCandidates = groups[kinds.pitApron].concat(groups[kinds.ground]);
        var coverEdgeCandidates = groups[kinds.solidEdge].concat(groups[kinds.cover]);
        var materialEdgeCandidates = material && material.blendEdges && !material.edgeTilesOnly ?
            groups[kinds.secondaryEdge].concat(groups[kinds.ground], groups[kinds.secondary]) : [];
        var blendTones = material && material.blendTones || [3, 7, 5];
        var east = rules.east;
        var south = rules.south;
        // Alternating scans consider every edge from both directions. Stable
        // hash tie-breaking keeps the same seed reproducible on every render.
        for(var sweep = 0; sweep < 4; ++sweep) {
            for(var step = 0; step < size; ++step) {
                var index = sweep % 2 ? size - 1 - step : step;
                var role = roles[index];
                if(role < 0)
                    continue;
                var tx = index % width;
                var ty = Math.floor(index / width);
                neighbors[0] = ty > 0 ? index - width : -1;
                neighbors[1] = tx < width - 1 ? index + 1 : -1;
                neighbors[2] = ty < height - 1 ? index + width : -1;
                neighbors[3] = tx > 0 ? index - 1 : -1;
                var materialEdge = material && material.blendEdges && role === kinds.secondaryEdge;
                var candidates = materialEdge && materialEdgeCandidates.length ? materialEdgeCandidates :
                    role === kinds.shore ? shoreCandidates :
                    role === kinds.secondaryShore ? secondaryShoreCandidates :
                    role === kinds.pitEdge ? ledgeCandidates :
                    role === kinds.pitApron ? apronCandidates :
                    role === kinds.solidEdge ? coverEdgeCandidates : groups[role];
                var shore = role === kinds.shore || role === kinds.secondaryShore;
                var transition = shore || role === kinds.pitEdge || role === kinds.solidEdge;
                var bodyRole = shore ? kinds.water :
                    role === kinds.pitEdge ? kinds.pit : kinds.cover;
                var best = -Infinity;
                var picked = candidates[0];
                var salt = MapGen.Random.HashTile(c.Seed, tx, ty, 34103);
                var preferredGround = role === kinds.ground && groundPalette ?
                    groundPalette[salt % groundPalette.length] : -1;
                var north = neighbors[0] >= 0 ? selected[neighbors[0]] : -1;
                var right = neighbors[1] >= 0 ? selected[neighbors[1]] : -1;
                var below = neighbors[2] >= 0 ? selected[neighbors[2]] : -1;
                var west = neighbors[3] >= 0 ? selected[neighbors[3]] : -1;
                for(var j = 0; j < candidates.length; ++j) {
                    var tile = candidates[j];
                    var score = (salt >>> (j % 24) & 7) / 8 +
                        (rules.tiles[tile] === preferredGround ? 52 : 0);
                    for(var side = 0; side < 4; ++side) {
                        var neighbor = neighbors[side];
                        if(neighbor >= 0 && roles[neighbor] >= 0) {
                            var neighborRole = roles[neighbor];
                            score += rules.context[(tile * 4 + side) * roleCount + neighborRole] * 0.55;
                            if(materialEdge && (neighborRole === kinds.ground || neighborRole === kinds.secondary ||
                                neighborRole === kinds.secondaryEdge)) {
                                var darkSide = neighborRole === kinds.secondary ? blendTones[1] :
                                    neighborRole === kinds.ground ? blendTones[0] : blendTones[2];
                                score -= Math.abs(darkSide - rules.terrainEdges[tile * 4 + side]) * 4;
                            }
                            if(transition && neighborRole !== role &&
                                !(shore && (neighborRole === kinds.shore || neighborRole === kinds.secondaryShore))) {
                                var coverage = rules.terrainEdges[tile * 4 + side];
                                var sameTerrain = neighborRole === bodyRole ||
                                    (role === kinds.pitEdge && neighborRole === kinds.pitFace);
                                score -= Math.abs((sameTerrain ? 8 : 0) - coverage) * 5;
                            }
                        }
                    }
                    var row = tile * tileCount;
                    if(north >= 0) score += south[north * tileCount + tile];
                    if(right >= 0) score += east[row + right];
                    if(below >= 0) score += south[row + below];
                    if(west >= 0) score += east[west * tileCount + tile];
                    if(tile === repeatIndex) {
                        var repeats = (north === tile ? 1 : 0) + (right === tile ? 1 : 0) +
                            (below === tile ? 1 : 0) + (west === tile ? 1 : 0);
                        score -= repeats * canopyRepeat.cost;
                    }
                    if(score > best) {
                        best = score;
                        picked = tile;
                    }
                }
                selected[index] = picked;
            }
        }
        for(var cell = 0; cell < size; ++cell) {
            if(roles[cell] >= 0)
                tiles[cell % width][Math.floor(cell / width)] = rules.tiles[selected[cell]];
        }
    }
};
