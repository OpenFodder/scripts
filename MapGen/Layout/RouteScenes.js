var MapGen = MapGen || {};
MapGen.Layout = MapGen.Layout || {};

// Plan pauses and enclosing stands together, before building lots and forest
// allocation. Records describe preferred spaces, never new cover budgets.
MapGen.Layout.RouteScenes = {
    RoomDoors: function(c, pRect, pHorizontal) {
        var reservations = MapGen.Layout.Reservations;
        var occupied = c.Layers.occupied;
        var midX = (pRect.minX + pRect.maxX) / 2;
        var midY = (pRect.minY + pRect.maxY) / 2;
        var doors = [];
        for(var side = -1; side <= 1; side += 2) {
            var x = pHorizontal ? (side < 0 ? pRect.minX : pRect.maxX) : midX;
            var y = pHorizontal ? midY : (side < 0 ? pRect.minY : pRect.maxY);
            var dx = pHorizontal ? side : 0;
            var dy = pHorizontal ? 0 : side;
            var apron = { minX: Math.min(x, x + dx * 2) - Math.abs(dy),
                maxX: Math.max(x, x + dx * 2) + Math.abs(dy),
                minY: Math.min(y, y + dy * 2) - Math.abs(dx),
                maxY: Math.max(y, y + dy * 2) + Math.abs(dx) };
            for(var ay = apron.minY; ay <= apron.maxY; ++ay) {
                for(var ax = apron.minX; ax <= apron.maxX; ++ax) {
                    if(reservations.IsWater(c, ax, ay) || reservations.IsHardTerrain(c, ax, ay) ||
                        (reservations.At(c, ax, ay) & (reservations.BUFFER | reservations.FLOOR | reservations.DETAIL)) ||
                        MapGen.Layers.Get(occupied, ax, ay, 0))
                        return null;
                }
            }
            doors.push({ x:x, y:y, apron:apron });
        }
        return doors;
    },

    FitRoom: function(c, pCenter, pHorizontal, pRooms) {
        var cover = MapGen.Terrain.Cover;
        var offsets = [0, 3, -3, 6, -6];
        var wallOptions = { allowKeepClear: true, criticalClearance: 3, placementClearance: 2 };
        var selected = null;
        for(var candidate = 0; candidate < offsets.length; ++candidate) {
            var offset = offsets[candidate];
            var cx = pCenter.x + (pHorizontal ? 0 : offset);
            var cy = pCenter.y + (pHorizontal ? offset : 0);
            var hash = MapGen.Random.HashTile(c.Seed, cx, cy, 24923);
            var rx = 4 + hash % 3;
            var ry = 4 + (hash >>> 4) % 3;
            var rect = { minX: cx - rx, minY: cy - ry, maxX: cx + rx, maxY: cy + ry };
            if(rect.minX < 2 || rect.minY < 2 || rect.maxX >= c.Width - 2 ||
                rect.maxY >= c.Height - 2 || pRooms.some(function(other) {
                    return other.minX - 1 <= rect.maxX && other.maxX + 1 >= rect.minX &&
                        other.minY - 1 <= rect.maxY && other.maxY + 1 >= rect.minY;
                }))
                continue;

            var doors = this.RoomDoors(c, rect, pHorizontal);
            if(!doors)
                continue;
            var walls = [];
            for(var y = rect.minY; y <= rect.maxY; ++y) {
                for(var x = rect.minX; x <= rect.maxX; ++x) {
                    var vertical = x === rect.minX || x === rect.maxX;
                    var horizontal = y === rect.minY || y === rect.maxY;
                    var opening = pHorizontal ? vertical && Math.abs(y - cy) <= 1 :
                        horizontal && Math.abs(x - cx) <= 1;
                    if((vertical || horizontal) && !opening &&
                        MapGen.Layout.TerrainSpace.AllowsCover(c, x, y) &&
                        cover.CanStampTacticalCover(c, x, y, wallOptions))
                        walls.push({x:x, y:y});
                }
            }
            var enclosure = walls.length / (4 * (rx + ry) - 6);
            if(enclosure >= 0.54 && (!selected || enclosure > selected.enclosure))
                selected = { rect: rect, walls: walls, doors: doors, enclosure: enclosure };
        }
        return selected;
    },

    ApplyRooms: function(c) {
        var count = c.Profile.RouteRoomCount;
        if(!count || MapGen.Context.IsMultiplayer(c))
            return;

        var route = MapGen.Encounters.CampaignMainRoute(c);
        var points = route && route.points;
        if(!points || points.length < 12)
            return;

        var reservations = MapGen.Layout.Reservations;
        var get = MapGen.Layers.Get;
        var rooms = [];
        var samples = [0.5, 0.2, 0.8];
        for(var index = 0; index < count * samples.length && rooms.length < count; ++index) {
            var fraction = (index % count + samples[Math.floor(index / count)]) / count;
            var centerIndex = Math.round((0.17 + 0.66 * fraction) * (points.length - 1));
            var before = points[Math.max(0, centerIndex - 3)];
            var after = points[Math.min(points.length - 1, centerIndex + 3)];
            var horizontal = Math.abs(after.x - before.x) >= Math.abs(after.y - before.y);
            var fit = this.FitRoom(c, points[centerIndex], horizontal, rooms);
            if(!fit)
                continue;

            var rect = fit.rect;
            var walls = fit.walls;
            if(!c.Layers.roomFloor) {
                c.Layers.roomFloor = MapGen.Layers.Create(c.Width, c.Height, 0);
                c.Layers.roomWall = MapGen.Layers.Create(c.Width, c.Height, 0);
            }
            for(var y = rect.minY; y <= rect.maxY; ++y) {
                for(var x = rect.minX; x <= rect.maxX; ++x) {
                    if(reservations.IsWater(c, x, y) || reservations.IsHardTerrain(c, x, y) ||
                        get(c.Layers.occupied, x, y, 0))
                        continue;
                    c.Layers.roomFloor[x][y] = 1;
                }
            }
            for(var wall = 0; wall < walls.length; ++wall) {
                var point = walls[wall];
                c.Layers.roomFloor[point.x][point.y] = 0;
                c.Layers.roomWall[point.x][point.y] = 1;
                c.Layers.blocked[point.x][point.y] = 1;
            }
            rect.doors = [];
            for(var doorIndex = 0; doorIndex < fit.doors.length; ++doorIndex) {
                var door = fit.doors[doorIndex];
                reservations.Rect(c, door.apron, reservations.CLEAR);
                rect.doors.push({x:door.x, y:door.y});
            }
            for(var y = rect.minY; y <= rect.maxY; ++y) {
                for(var x = rect.minX; x <= rect.maxX; ++x) {
                    if(!c.Layers.roomFloor[x][y])
                        continue;
                    reservations.Rect(c, {minX:x, minY:y, maxX:x, maxY:y}, reservations.CLEAR);
                    if(x > rect.minX && x < rect.maxX && y > rect.minY && y < rect.maxY) {
                        var distance = Math.abs(2 * x - rect.minX - rect.maxX) +
                            Math.abs(2 * y - rect.minY - rect.maxY);
                        if(!rect.floorPoint || distance < rect.floorPoint.distance)
                            rect.floorPoint = {x:x, y:y, distance:distance};
                    }
                }
            }
            rect.wallCount = walls.length;
            rooms.push(rect);
        }
        if(rooms.length) {
            reservations.Apply(c);
            c.RouteRooms = rooms;
        }
    },

    Prepare: function(c,terrain) {
        if(!c.Profile.SceneForests || !c.RegionalPlan || MapGen.Context.IsMultiplayer(c)) return null;
        if(c.RouteScenes) return c.RouteScenes;
        var W=c.Width,H=c.Height,E=MapGen.Intent,get=MapGen.Layers.Get;
        var plan={rooms:[],shoulders:[],candidates:0},paths=c._regionalSceneRoutes || c.Paths || [];
        var obstacles=c.RegionalPlan.regions.map(function(r){return {x:r.point.x,y:r.point.y,rx:5,ry:4};});
        function dry(x,y) {
            if(x<4 || y<4 || x>=W-4 || y>=H-4) return false;
            return terrain ? terrain.terrain[y*W+x]===E.Terrain.LAND :
                !MapGen.Layout.Reservations.IsWater(c,x,y) && !MapGen.Layout.Reservations.IsHardTerrain(c,x,y) &&
                !get(c.Layers.outcrop,x,y,0);
        }
        function fits(x,y,wood) {
            var usable=0,total=0;
            for(var dy=-3;dy<=3;++dy) for(var dx=-4;dx<=4;++dx) {
                ++total;
                if(!dry(x+dx,y+dy)) {if(!wood) return false;continue;}
                var clear=terrain ? terrain.movement[(y+dy)*W+x+dx]&E.Movement.KEEP_CLEAR :
                    get(c.Layers.keepClear,x+dx,y+dy,0) || get(c.Layers.path,x+dx,y+dy,0);
                if(!clear) ++usable;
            }
            return usable>=total*(wood ? 0.80 : 0.50);
        }
        function apart(point,list,extra) {
            for(var i=0;i<list.length;++i) {
                var p=list[i],dx=(point.x-p.x)/(p.rx+extra),dy=(point.y-p.y)/(p.ry+extra);
                if(dx*dx+dy*dy<1) return false;
            }
            return true;
        }
        var candidates=[],limit=Math.min(3,1+Math.floor(W*H/5000));
        for(var p=0;p<paths.length && candidates.length<512;++p) {
            var points=paths[p].points || [];
            if(paths[p].role==="planned_structure_access") continue;
            for(var j=8;j<points.length-6 && candidates.length<512;j+=6) {
                var a=points[j-3],b=points[j+3],pt=points[j],dx=b.x-a.x,dy=b.y-a.y;
                var length=Math.max(1,Math.sqrt(dx*dx+dy*dy));
                for(var side=-1;side<=1 && candidates.length<512;side+=2) {
                    var distance=7+MapGen.Random.HashTile(c.Seed,j,p,24903)%3;
                    var candidate={x:Math.round(pt.x-dy/length*distance*side),
                        y:Math.round(pt.y+dx/length*distance*side),rx:7,ry:5,path:p,step:j};
                    if(apart(candidate,obstacles,5)) candidates.push(candidate);
                }
            }
        }
        plan.candidates=candidates.length;
        // Prefer a different part of the route for each scene. Clearings and
        // shoulders use separate fit tests and share their exclusion list.
        candidates.sort(function(a,b){return MapGen.Random.HashTile(c.Seed,a.x,a.y,24907)-
            MapGen.Random.HashTile(c.Seed,b.x,b.y,24907) || a.y-b.y || a.x-b.x;});
        var used=[];
        for(var kind=0;kind<2;++kind) {
            var wood=kind===0,list=wood ? plan.shoulders : plan.rooms;
            for(var i=0;i<candidates.length && list.length<limit;++i) {
                var point=candidates[i];
                if(!apart(point,used,6) || !fits(point.x,point.y,wood)) continue;
                var scene={x:point.x,y:point.y,rx:7,ry:5,path:point.path,step:point.step};
                if(!wood) {scene.route=true;scene.kind="woodland_clearing";}
                list.push(scene);used.push(scene);
            }
        }
        c.RouteScenes=plan;
        c.RegionalPlan.sceneRooms=plan.rooms;
        c.RegionalPlan.routeShoulders=plan.shoulders;
        return plan;
    }
};
