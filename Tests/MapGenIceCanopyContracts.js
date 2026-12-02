// Native executable regression for supported grove sides and detached tabs.
(function() {
    var file=new FileIO("mapgen_ice_canopy_contracts.json",false),checks=0;
    function check(ok,message) {if(!ok) throw new Error("Ice canopy contract: "+message);++checks;}
    try {
        OpenFodder.start();OpenFodder.createPhases(1,Scenario.Random);
        var live=Session.MapGenContext,I=MapGen.Terrain.Smoothing.Ice,L=MapGen.Layers;
        check(live.Materialized && live.LiveValidation.ok,"native ice campaign passes live validation");
        function probe() {
            var c=MapGen.Context.Create({Seed:81519,ProfileName:"grammar_ice",Overrides:{
                Width:48,Height:40,AspectRatioPalette:[]}});
            c._iceStructProximity={W:c.Width,H:c.Height,near2:new Uint8Array(c.Width*c.Height),
                near3:new Uint8Array(c.Width*c.Height)};
            return c;
        }
        function grove(c,width,height,rounded) {
            var chars=L.Create(c.Width,c.Height,"#");
            for(var y=15;y<15+height;++y) for(var x=20;x<20+width;++x)
                if(!rounded || !((x===20 || x===19+width) && (y===15 || y===14+height))) {
                    chars[x][y]="T";c.Layers.blocked[x][y]=1;
                }
            return chars;
        }
        function count(chars) {
            var n=0;for(var x=0;x<chars.length;++x) for(var y=0;y<chars[x].length;++y)
                if(I.IsTreeCharValue(chars[x][y])) ++n;
            return n;
        }
        for(var size=0;size<2;++size) {
            var c=probe(),width=size ? 9 : 7,height=7,chars=grove(c,width,height,true),original=count(chars);
            function tree(x,y){return I.IsTreeCharValue(L.Get(chars,x,y,"#"));}
            check(I.TreeExplicitSideStackFits(tree,"leftedge",20,20) &&
                I.TreeExplicitSideStackFits(tree,"rightedge",19+width,20),"both grove sides have original atlas stacks "+size);
            for(var pass=0;pass<3;++pass) {
                I.TrimUnsupportedTreeProtrusionChars(c,chars);
                I.TrimUnsupportedTreeTopSideTabs(c,chars);
                I.NormalizeIceTreeTopology(c,chars,I.TreeRuntimeData());
                check(count(chars)===original,"repeated cleanup preserves complete grove contour "+size+"/"+pass);
            }
            var R=MapGen.Layout.Reservations;
            R.Rect(c,{minX:20,minY:18,maxX:20,maxY:18},R.CLEAR|R.ROUTE);
            R.ApplyChars(c,chars);
            check(!tree(20,18),"route clearance still removes a supported tree cell "+size);
        }
        var c=probe(),chars=grove(c,7,7,false);
        for(var side=0;side<2;++side) {
            var x=side ? 27 : 19;chars[x][15]=chars[x][16]="T";
        }
        I.TrimUnsupportedTreeProtrusionChars(c,chars);I.TrimUnsupportedTreeTopSideTabs(c,chars);
        check(chars[19][15]==="#" && chars[19][16]==="#" && chars[27][15]==="#" && chars[27][16]==="#",
            "detached two-cell canopy tabs are still removed on both sides");
        check(count(chars)===49,"tab removal leaves the supported body intact");
        chars[19][18]=chars[27][18]="T";
        I.TrimUnsupportedTreeProtrusionChars(c,chars);I.TrimUnsupportedTreeTopSideTabs(c,chars);
        check(chars[19][18]==="#" && chars[27][18]==="#" && count(chars)===49,
            "single-cell canopy flaps are removed without eroding the grove");
        c=probe();chars=L.Create(c.Width,c.Height,"#");
        var tiles=L.Create(c.Width,c.Height,0);
        for(var y=16;y<=21;++y) {chars[20][y]="T";chars[21][y]="T";}
        chars[20][15]="T";
        tiles[21][15]=24;tiles[22][16]=24;
        I.PolishTreeGroundBoundaryGaps(c,chars,tiles,I.Data().treeGroundBoundary);
        check(tiles[22][15]===0,"diagonal canopy steps do not create a detached outer shadow triangle");
        check(tiles[22][17]===63 && tiles[22][21]===45,
            "continuous east canopy shading retains its original side and base tiles");
        var before=JSON.stringify(tiles);
        I.PolishTreeGroundBoundaryGaps(c,chars,tiles,I.Data().treeGroundBoundary);
        check(JSON.stringify(tiles)===before,"canopy shadow gap repair is stable on a second pass");
        file.writeLine(JSON.stringify({ok:true,checks:checks}));
    } finally {file.close();}
})();
