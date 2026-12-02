// Real executable, including native ice edge fitting. No alternate JS host.
(function() {
    var file=new FileIO("mapgen_ground_scene_contracts.json",false), checks=[];
    function check(ok,message) {
        if(!ok) throw new Error("Ground scene contract: "+message);
        checks.push(message);
    }
    try {
        OpenFodder.start();
        OpenFodder.createPhases(1,Scenario.Random);
        var c=Session.MapGenContext, G=MapGen.Terrain.GroundScenes, samples=[];
        check(c.Materialized && c.LiveValidation.ok,"native map passes final live validation");
        var blockedPoint=null;
        for(var y=1;y<c.Height-1 && !blockedPoint;++y) for(var x=1;x<c.Width-1;++x)
            if(!MapGen.Integration.GroundActorCellStandable(c,x,y)) {blockedPoint={x:x,y:y};break;}
        check(!!blockedPoint,"native fixture includes terrain unsuitable for ground decor");
        var decor={spriteType:13,kind:"ambient_decor",point:blockedPoint};
        check(MapGen.Integration.PlaceGrammarSpritePlacement(decor)===false && decor.droppedTerrain,
            "ground scenery is omitted when final terrain cannot support it");
        var counts={eligible:0,ground:0,occupied:0,clear:0,path:0}, values={};
        for(var y=2;y<c.Height-2;++y) for(var x=2;x<c.Width-2;++x) {
            var ice=c.Profile.TerrainType===Terrain.Types.Ice;
            if(G.Eligible(c,x,y,ice,false)) ++counts.eligible;
            if((ice ? [0,1] : MapGen.Terrain.SurfaceDetail.Ground).indexOf(c.Map.TileGet(x,y))<0) continue;
            ++counts.ground;
            var occupied=MapGen.Layers.Get(c.Layers.occupied,x,y,0);
            if(occupied) { ++counts.occupied; values[String(occupied)]=(values[String(occupied)] || 0)+1; }
            if(MapGen.Layers.Get(c.Layers.keepClear,x,y,0)) ++counts.clear;
            if(MapGen.Layers.Get(c.Layers.path,x,y,0)) ++counts.path;
        }
        for(var biome=0;biome<2;++biome) {
            var patch=G.Patch(98121,13,11,!!biome,false);
            check(!!patch,"complete rectangular patch fits biome "+biome);
            check(JSON.stringify(patch)===JSON.stringify(G.Patch(98121,13,11,!!biome,false)),
                "patch fitting replays exactly for biome "+biome);
            samples.push(patch);
            var profile=MapGen.Profiles.Resolve(biome ? "grammar_ice" : "grammar_jungle",
                {Width:40,Height:40,AspectRatioPalette:[]},MapGen.Random.CreateSeeded(19));
            var probe=MapGen.Context.Create({Seed:19,Profile:profile,GameMode:MapGen.Context.GameModes.Campaign()});
            var tiles=MapGen.Layers.Create(40,40,biome ? 0 : 123);
            probe.Map={TileGet:function(x,y){return tiles[x][y];},TileSet:function(x,y,t){tiles[x][y]=t;}};
            probe.RenderedMap={Tiles:tiles};
            check(G.Fit(probe,patch,10,10,false),"whole patch fits empty dry ground "+biome);
            var before=JSON.stringify(tiles);
            probe.Layers.water[15][15]=1;
            check(!G.Fit(probe,patch,10,10,false) && JSON.stringify(tiles)===before,
                "one wet cell rejects the patch without any tile writes "+biome);
            probe.Layers.water[15][15]=0;
            MapGen.Layout.Reservations.Rect(probe,{minX:15,minY:15,maxX:15,maxY:15},
                MapGen.Layout.Reservations.CLEAR|MapGen.Layout.Reservations.ROUTE);
            check(!G.Fit(probe,patch,10,10,false),"ordinary patches preserve route clearance "+biome);
            check(G.Fit(probe,patch,10,10,true)===!biome,"only walkable grass forecourts may overlap an approach "+biome);
            for(var variant=0;variant<12;++variant) {
                var w=variant===0 ? (biome ? 7 : 9) : 9+variant%7, h=variant===0 ? 7 : 8+variant%5;
                var fitted=G.Patch(18200+variant,w,h,!!biome,biome ? "organic" : true) ||
                    G.Patch(18200+variant,w,h,!!biome,false);
                check(!!fitted,"complete material patch across varied dimensions "+biome+"/"+variant);
                samples.push(fitted);
            }
        }
        var curved=G.Patch(91823,15,12,false,true);
        check(!!curved && curved.tiles[2][2]===123 && curved.tiles[7][5]===0,
            "large grass patches retain curved corners and a continuous interior");
        file.writeLine(JSON.stringify({ok:true,checks:checks.length,counts:counts,occupiedValues:values,samples:samples}));
    } finally {file.close();}
})();
