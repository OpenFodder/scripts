// Native-only differential check against the previous exhaustive search.
(function() {
    var G=MapGen.Terrain.GroundScenes, I=MapGen.Integration, checks=0;
    var find=G.Find, queries=0, exhaustiveQueries=0, searches=0;
    var file=new FileIO("mapgen_ground_search_contracts.json",false);
    function check(ok,message) {if(!ok) throw new Error("Ground search contract: "+message);++checks;}
    function exhaustive(c,patch,anchor,sat,placed,limit) {
        var best=null,score=limit;
        for(var y=2;y<=c.Height-patch.height-2;++y) for(var x=2;x<=c.Width-patch.width-2;++x) {
            if(I.StructureSATSum(sat,c.Width,c.Height,x,y,x+patch.width-1,y+patch.height-1)) continue;
            var dx=x+patch.width/2-anchor.x,dy=y+patch.height/2-anchor.y;
            var value=dx*dx+dy*dy+MapGen.Random.HashTile(c.Seed,x,y,24617)%17;
            if(value>=score) continue;
            var apart=true;
            for(var p=0;p<placed.length;++p) {
                var other=placed[p];
                if(x<other.x+other.width+5 && x+patch.width+5>other.x &&
                    y<other.y+other.height+5 && y+patch.height+5>other.y) apart=false;
            }
            if(apart) {best={x:x,y:y};score=value;}
        }
        return best;
    }
    try {
        // Count only rectangle queries made by actual campaign searches.
        G.Find=function(c,patch,anchor,sat,placed,limit) {
            var sum=I.StructureSATSum;
            I.StructureSATSum=function(){++queries;return sum.apply(this,arguments);};
            ++searches;
            exhaustiveQueries+=Math.max(0,c.Width-patch.width-3)*Math.max(0,c.Height-patch.height-3);
            try {return find.apply(this,arguments);} finally {I.StructureSATSum=sum;}
        };
        OpenFodder.start();OpenFodder.createPhases(1,Scenario.Random);
        G.Find=find;
        check(Session.MapGenContext.LiveValidation.ok,"native campaign remains valid");
        var seeds=[0,1,2147483647,4294967295],limits=[0,0.5,25,100,324,Infinity];
        var sizes=[{width:7,height:7},{width:8,height:10},{width:13,height:9}];
        for(var s=0;s<seeds.length;++s) for(var layout=0;layout<4;++layout) {
            var c={Width:36,Height:32,Seed:seeds[s]},rows=[];
            for(var y=0;y<c.Height;++y) {rows[y]=[];
                for(var x=0;x<c.Width;++x) rows[y][x]=layout===1 ? 1 : layout===2 ?
                    (MapGen.Random.HashTile(c.Seed,x,y,8123)%197===0 ? 1 : 0) :
                    layout===3 && x>15 && x<20 && y<24 ? 1 : 0;
            }
            var sat=I.BuildStructureSAT(rows,c.Width,c.Height);
            var anchor={x:[-2,17.5,35,22][s],y:[16,0.5,31,25][s]};
            var placed=layout===3 ? [{x:6,y:22,width:7,height:7}] : [];
            for(var p=0;p<sizes.length;++p) for(var l=0;l<limits.length;++l) {
                var expected=exhaustive(c,sizes[p],anchor,sat,placed,limits[l]);
                var actual=G.Find(c,sizes[p],anchor,sat,placed,limits[l]);
                check(JSON.stringify(actual)===JSON.stringify(expected),
                    "exhaustive replay "+s+"/"+layout+"/"+p+"/"+l);
            }
        }
        check(searches>0 && queries<exhaustiveQueries,"native searches skip impossible winners");
        file.writeLine(JSON.stringify({ok:true,checks:checks,searches:searches,
            rectangleQueries:queries,exhaustiveRectangleQueries:exhaustiveQueries}));
    } finally {G.Find=find;file.close();}
})();
