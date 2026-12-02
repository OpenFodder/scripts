// Native-host contracts for settlement fence art, supported hut targets, and
// atomic late detail commits. The native host supplies one accepted campaign
// context; the remaining checks use synthetic terrain and metadata.
(function() {
    var resultFile = new FileIO("mapgen_settlement_detail_contracts.json", false);
    var checks = [];
    function check(ok, message) {
        if(!ok) throw new Error("MapGen settlement detail contract: " + message);
        checks.push(message);
    }
    function context(seed, profileName, terrainType, terrainSub, visual) {
        var profile = MapGen.Profiles.Resolve(profileName, {
            Width: 64, Height: 48, AspectRatioPalette: [],
            RegionalComposition: true
        }, MapGen.Random.CreateSeeded(seed));
        profile.TerrainType = terrainType;
        profile.TerrainTypeSub = terrainSub;
        profile.VisualComposition = visual ? "open_woods" : "";
        profile.GrammarLiveObjectiveLabel = "destroy_buildings";
        profile.GrammarStructureTargetMax = 8;
        profile.GrammarResolvedStructureTargetMax = 8;
        profile.MapScaleStructureFloor = 0;
        profile.GrammarBeachBuildingTarget = profileName === "grammar_beach" ? 5 : 0;
        var c = MapGen.Context.Create({Seed:seed, Profile:profile,
            GameMode:MapGen.Context.GameModes.Campaign()});
        c.GrammarPlan = {intent:{objectiveLabel:"destroy_buildings"},
            objectivePlan:{doors:[],structures:[{},{},{},{},{}]}};
        return c;
    }
    function grid(width,height,value) {
        var out = [];
        for(var x=0;x<width;++x) {
            out[x]=[];
            for(var y=0;y<height;++y) out[x][y]=value;
        }
        return out;
    }
    function rowGrid(height,width,value) {
        var out=[];
        for(var y=0;y<height;++y) {
            out[y]=[];
            for(var x=0;x<width;++x) out[y][x]=value;
        }
        return out;
    }
    function keyMap(cells) {
        var out={};
        for(var i=0;i<cells.length;++i) out[cells[i].x+","+cells[i].y]=cells[i].tile;
        return out;
    }
    function testCommit(c) {
        var W=c.Width,H=c.Height,mapTiles=grid(W,H,0);
        c.Map={TileGet:function(x,y){return mapTiles[x][y];},
            TileSet:function(x,y,t){mapTiles[x][y]=t;}};
        c.RenderedMap={Tiles:grid(W,H,0)};
        c.IntentMap={terrain:[],movement:[],claim:[],owner:[]};
        var n=W*H;
        for(var i=0;i<n;++i) {
            c.IntentMap.terrain[i]=MapGen.Intent.Terrain.LAND;
            c.IntentMap.movement[i]=MapGen.Intent.Movement.WALKABLE;
            c.IntentMap.claim[i]=0; c.IntentMap.owner[i]=MapGen.Intent.Owner.NONE;
        }
        return {tiles:mapTiles, rendered:c.RenderedMap.Tiles};
    }
    try {
        OpenFodder.start();
        OpenFodder.createPhases(1, Scenario.Random);
        var generated=Session.MapGenContext;
        check(!!generated && generated.Materialized && generated.LiveValidation &&
            generated.LiveValidation.ok === true,
            "one executable campaign context is accepted before synthetic checks");

        var bounds={minX:10,minY:12,maxX:20,maxY:22};
        var ordinary=keyMap(MapGen.Layout.SettlementDetails.Fence(bounds,13,0,false));
        check(ordinary["10,12"]===325 && ordinary["20,12"]===326 &&
            ordinary["10,22"]===345 && ordinary["20,22"]===346 &&
            ordinary["11,22"]===306 && ordinary["16,22"]===305 &&
            ordinary["12,22"]===undefined && ordinary["13,22"]===undefined &&
            ordinary["14,22"]===undefined && ordinary["15,22"]===undefined,
            "fence corners and end caps leave the four-cell front passage open");
        var frontOpen=keyMap(MapGen.Layout.SettlementDetails.Fence(bounds,13,0,true));
        check(frontOpen["11,22"]===306 && frontOpen["19,22"]===305 &&
            frontOpen["12,22"]===undefined && frontOpen["18,22"]===undefined,
            "wide open-front variant keeps authored end caps around its passage");
        var left=keyMap(MapGen.Layout.SettlementDetails.Fence(bounds,13,-1,false));
        var right=keyMap(MapGen.Layout.SettlementDetails.Fence(bounds,13,1,false));
        check(left["10,13"]===346 && left["9,13"]===305 &&
            left["10,20"]===326 && left["9,20"]===305 &&
            right["20,13"]===345 && right["21,13"]===306 &&
            right["20,20"]===325 && right["21,20"]===306,
            "both side openings use matching corner turns and authored caps");

        var fenceContext=context(9100,"grammar_ice",Terrain.Types.Ice,0,true);
        var fenceSite={rect:{minX:30,minY:20,maxX:34,maxY:24},
            accessPoint:{x:32,y:25},accessPath:[{x:32,y:27},{x:32,y:29}]};
        var clearGeometry={water:rowGrid(fenceContext.Height,fenceContext.Width,0),
            cliff:rowGrid(fenceContext.Height,fenceContext.Width,0)};
        var plannedFence=MapGen.Layout.SettlementDetails.FindFence(fenceContext,clearGeometry,fenceSite);
        var frontCourtClear=!!plannedFence, fenceInBounds=!!plannedFence, accessPathClear=!!plannedFence;
        if(plannedFence) for(var fi=0;fi<plannedFence.length;++fi) {
            var fp=plannedFence[fi];
            if(fp.x<0 || fp.y<0 || fp.x>=fenceContext.Width || fp.y>=fenceContext.Height)
                fenceInBounds=false;
            if(fp.x>=fenceSite.rect.minX-1 && fp.x<=fenceSite.rect.maxX+1 &&
                fp.y>=fenceSite.rect.maxY+1 && fp.y<=fenceSite.rect.maxY+2)
                frontCourtClear=false;
            for(var ai=0;ai<fenceSite.accessPath.length;++ai)
                if(Math.abs(fp.x-fenceSite.accessPath[ai].x)<=1 &&
                    Math.abs(fp.y-fenceSite.accessPath[ai].y)<=1) accessPathClear=false;
        }
        check(!!plannedFence && fenceInBounds && frontCourtClear && accessPathClear,
            "open terrain yields an in-bounds fence that preserves the front court and access path");
        var extent={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
        for(var fi=0;fi<plannedFence.length;++fi) {
            var fp=plannedFence[fi];
            extent.minX=Math.min(extent.minX,fp.x); extent.maxX=Math.max(extent.maxX,fp.x);
            extent.minY=Math.min(extent.minY,fp.y); extent.maxY=Math.max(extent.maxY,fp.y);
        }
        check(extent.minX<fenceSite.rect.minX && extent.maxX>fenceSite.rect.maxX &&
            extent.minY<fenceSite.rect.minY && extent.maxY>fenceSite.rect.maxY,
            "planned compound contains its complete building footprint");
        clearGeometry.water[17][32]=1;
        check(MapGen.Layout.SettlementDetails.FindFence(fenceContext,clearGeometry,fenceSite)===null,
            "blocked rear rail cannot fall back to a detached empty side yard");
        clearGeometry.water[17][32]=0;
        var R=MapGen.Layout.Reservations, chars=grid(fenceContext.Width,fenceContext.Height,"W");
        R.Rect(fenceContext,{minX:8,minY:8,maxX:10,maxY:10},R.CLEAR|R.DRY);
        R.Rect(fenceContext,{minX:14,minY:8,maxX:14,maxY:8},R.CLEAR);
        R.ApplyChars(fenceContext,chars);
        check(chars[8][8]==="#" && chars[9][9]==="#" && chars[10][10]==="#" && chars[14][8]==="W",
            "architectural dry margins replace wet ice while ordinary clearance preserves it");
        var routeBlocked=context(91001,"grammar_ice",Terrain.Types.Ice,0,true);
        MapGen.Layout.Reservations.Rect(routeBlocked,
            {minX:0,minY:0,maxX:routeBlocked.Width-1,maxY:routeBlocked.Height-1},
            MapGen.Layout.Reservations.ROUTE);
        check(MapGen.Layout.SettlementDetails.FindFence(routeBlocked,
            {water:rowGrid(routeBlocked.Height,routeBlocked.Width,0),
                cliff:rowGrid(routeBlocked.Height,routeBlocked.Width,0)},fenceSite)===null,
            "fence placement rejects terrain reserved entirely for route travel");
        var waterBlocked=context(91002,"grammar_ice",Terrain.Types.Ice,0,true);
        var waterGeometry={water:rowGrid(waterBlocked.Height,waterBlocked.Width,1),
            cliff:rowGrid(waterBlocked.Height,waterBlocked.Width,0)};
        var cliffGeometry={water:rowGrid(waterBlocked.Height,waterBlocked.Width,0),
            cliff:rowGrid(waterBlocked.Height,waterBlocked.Width,1)};
        check(MapGen.Layout.SettlementDetails.FindFence(waterBlocked,waterGeometry,fenceSite)===null &&
            MapGen.Layout.SettlementDetails.FindFence(waterBlocked,cliffGeometry,fenceSite)===null,
            "fence placement rejects water and cliff footprints");

        var ice=context(9101,"grammar_ice",Terrain.Types.Ice,0,true);
        var jungle=context(9102,"grammar_jungle",Terrain.Types.Jungle,0,true);
        var beach=context(9103,"grammar_beach",Terrain.Types.Jungle,1,true);
        var legacy=context(9104,"grammar_ice",Terrain.Types.Ice,0,false);
        var results=[];
        var cases=[ice,jungle,beach,legacy];
        for(var k=0;k<cases.length;++k) {
            var req=MapGen.Integration.CampaignBuildingRequirements(cases[k]);
            var total=MapGen.Integration.FlattenBuildings(req).length;
            results.push({req:req,total:total});
        }
        check(results[0].total===5 && results[1].total===5 &&
            results[0].req.hut.soldier>0 && results[1].req.hut.soldier>0,
            "active ice and jungle sub0 requirements retain target totals and use supported soldier huts");
        check(results[2].total===5 && results[2].req.hut.soldier===0 &&
            results[3].total===5 && results[3].req.hut.soldier===0,
            "beach sub1 and legacy requirements preserve counts without unsupported soldier huts");

        var saved={hut:Session.HutPositions,enemy:Session.EnemyHutPositions,
            barracks:Session.BarracksPositions,bunker:Session.BunkerPositions,
            tileType:Map.getTileType,tileSub:Map.getTileSub,tileSet:Map.TileSet,spriteAdd:Map.SpriteAdd};
        try {
            Session.HutPositions=[]; Session.EnemyHutPositions=[];
            Session.BarracksPositions=[]; Session.BunkerPositions=[];
            Map.getTileType=function(){return Terrain.Types.Ice;};
            Map.getTileSub=function(){return 0;};
            Map.TileSet=function(){}; Map.SpriteAdd=function(){};
            var soldier={x:160,y:160}, civilian={x:240,y:160};
            check(Structures.Place(soldier,Structures.Ice.Hut,0,"soldier","hut")===true &&
                Structures.PlaceHut(civilian,"civilian")===true &&
                Session.EnemyHutPositions.length===1 &&
                Session.getEnemyBuildings().indexOf(soldier)>=0 &&
                Session.getEnemyBuildings().indexOf(civilian)<0 &&
                Session.HutPositions.indexOf(civilian)>=0,
                "soldier hut placement is tracked as an enemy building while civilian hut stays excluded");
        } finally {
            Session.HutPositions=saved.hut; Session.EnemyHutPositions=saved.enemy;
            Session.BarracksPositions=saved.barracks; Session.BunkerPositions=saved.bunker;
            Map.getTileType=saved.tileType; Map.getTileSub=saved.tileSub;
            Map.TileSet=saved.tileSet; Map.SpriteAdd=saved.spriteAdd;
        }

        var rejected=context(9105,"grammar_ice",Terrain.Types.Ice,0,true);
        var rejectMap=testCommit(rejected);
        rejectMap.tiles[20][20]=0; rejectMap.tiles[21][20]=9;
        rejected.SettlementDetails={tiles:0,stamps:[{committed:false,cells:[
            {x:20,y:20,tile:304},{x:21,y:20,tile:304}]}]};
        MapGen.Layout.SettlementDetails.Commit(rejected);
        check(rejectMap.tiles[20][20]===0 && rejectMap.tiles[21][20]===9 &&
            rejected.SettlementDetails.tiles===0 && !rejected.SettlementDetails.stamps[0].committed,
            "one invalid source tile rejects the whole stamp before any map write");

        var occupied=context(9106,"grammar_ice",Terrain.Types.Ice,0,true);
        var occupiedMap=testCommit(occupied);
        occupied.Layers.occupied[21][20]=1;
        occupied.SettlementDetails={tiles:0,stamps:[{committed:false,cells:[
            {x:20,y:20,tile:304},{x:21,y:20,tile:304}]}]};
        MapGen.Layout.SettlementDetails.Commit(occupied);
        check(occupiedMap.tiles[20][20]===0 && occupiedMap.tiles[21][20]===0 &&
            occupied.SettlementDetails.tiles===0,
            "structure occupancy rejects the whole stamp without a partial write");

        var accepted=context(9107,"grammar_ice",Terrain.Types.Ice,0,true);
        var acceptedMap=testCommit(accepted);
        accepted.Layers.occupied[22][20]="settlement_detail_plan";
        accepted.Layers.occupied[23][20]="settlement_detail_plan";
        accepted.SettlementDetails={tiles:0,stamps:[{committed:false,cells:[
            {x:22,y:20,tile:304},{x:23,y:20,tile:305}]}]};
        MapGen.Layout.SettlementDetails.Commit(accepted);
        var cell=20*accepted.Width+22, intent=accepted.IntentMap;
        check(acceptedMap.tiles[22][20]===304 && acceptedMap.rendered[22][20]===304 &&
            accepted.Layers.occupied[22][20]==="settlement_detail" &&
            intent.movement[cell]===MapGen.Intent.Movement.BLOCKED &&
            intent.owner[cell]===MapGen.Intent.Owner.STRUCTURE &&
            (intent.claim[cell]&MapGen.Intent.Claim.STRUCT_WALL)!==0,
            "accepted stamp writes map and render grids while reserving blocked structure intent");
        MapGen.Layout.SettlementDetails.Commit(accepted);
        check(accepted.SettlementDetails.tiles===2 && acceptedMap.tiles[23][20]===305,
            "planned reservation marker is accepted and repeated commits do not duplicate tile counts");
        acceptedMap.rendered[22][20]=0;
        MapGen.Layout.SettlementDetails.Repaint(accepted);
        var repainted=acceptedMap.rendered[22][20];
        MapGen.Layout.SettlementDetails.Repaint(accepted);
        check(repainted===304 && acceptedMap.rendered[22][20]===repainted,
            "repaint restores committed fence art idempotently after terrain finalization");

        resultFile.writeLine(JSON.stringify({ok:true,checks:checks.length,
            generatedProfile:generated.Profile ? generated.Profile.Name : ""}));
    } finally {
        resultFile.close();
    }
})();
