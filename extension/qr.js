/* Minimal QR code generator (module matrix only) based on Kazuhiko Arase's qrcode-generator. */
/* Compressed subset sufficient for byte/alnum/url with auto version + M EC. */
(function(global){
  // qrcode(typeNumber, errorCorrectLevel)
  var QRMode={MODE_8BIT_BYTE:4};
  var QRErrorCorrectLevel={L:1,M:0,Q:3,H:2};
  var QRMaskPattern={PATTERN000:0,PATTERN001:1,PATTERN010:2,PATTERN011:3,PATTERN100:4,PATTERN101:5,PATTERN110:6,PATTERN111:7};
  function qrcode(typeNumber,errorCorrectLevel){
    var PAD0=0xec,PAD1=0x11;
    var _typeNumber=typeNumber;
    var _errorCorrectLevel=QRErrorCorrectLevel[errorCorrectLevel]!==undefined?QRErrorCorrectLevel[errorCorrectLevel]:QRErrorCorrectLevel.M;
    var _modules=null;var _moduleCount=0;var _dataList=[];var _dataCache=null;
    var _this={
      addData:function(data){_dataList.push(qr8BitByte(data));_dataCache=null;},
      isDark:function(row,col){if(_modules[row][col]!==undefined)return _modules[row][col];else return false;},
      getModuleCount:function(){return _moduleCount;},
      make:function(){makeImpl(false,getBestMaskPattern());}
    };
    function makeImpl(test,maskPattern){_moduleCount=_typeNumber?(_typeNumber-1)*4+21:21;_modules=new Array(_moduleCount);for(var row=0;row<_moduleCount;row++){_modules[row]=new Array(_moduleCount);for(var col=0;col<_moduleCount;col++){_modules[row][col]=null;}}
      setupPositionProbePattern(0,0);setupPositionProbePattern(_moduleCount-7,0);setupPositionProbePattern(0,_moduleCount-7);
      setupPositionAdjustPattern();setupTimingPattern();
      var data=getData();
      mapData(data,maskPattern);
    }
    function getBestMaskPattern(){var minLostPoint=0;var pattern=0;for(var i=0;i<8;i++){makeImpl(true,i);var lostPoint=QRUtil.getLostPoint(_this);if(i==0||minLostPoint>lostPoint){minLostPoint=lostPoint;pattern=i;}}
      makeImpl(false,pattern);return pattern;}
    function setupPositionProbePattern(row,col){for(var r=-1;r<=7;r++){if(row+r<=-1||_moduleCount<=row+r)continue;for(var c=-1;c<=7;c++){if(col+c<=-1||_moduleCount<=col+c)continue;if((0<=r&&r<=6&&(c==0||c==6))||(0<=c&&c<=6&&(r==0||r==6))||(2<=r&&r<=4&&2<=c&&c<=4))_modules[row+r][col+c]=true;else _modules[row+r][col+c]=false;}}}
    function setupTimingPattern(){for(var r=8;r<_moduleCount-8;r++){if(_modules[r][6]!==null)continue;_modules[r][6]=(r%2==0);}for(var c=8;c<_moduleCount-8;c++){if(_modules[6][c]!==null)continue;_modules[6][c]=(c%2==0);}}
    function setupPositionAdjustPattern(){var pos=QRUtil.getPatternPosition(_typeNumber||1);for(var i=0;i<pos.length;i++){for(var j=0;j<pos.length;j++){var row=pos[i],col=pos[j];if(_modules[row][col]!==null)continue;for(var r=-2;r<=2;r++){for(var c=-2;c<=2;c++){_modules[row+r][col+c]=(r==-2||r==2||c==-2||c==2||(r==0&&c==0));}}}}}
    function mapData(data,maskPattern){var inc=-1,row=_moduleCount-1,bitIndex=7,byteIndex=0;for(var col=_moduleCount-1;col>0;col-=2){if(col==6)col--;for(;;){for(var c=0;c<2;c++){if(_modules[row][col-c]===null){var dark=false;if(byteIndex<data.length){dark=((data[byteIndex]>>>bitIndex)&1)==1;}var mask=QRUtil.getMask(maskPattern,row,col-c);_modules[row][col-c]=(!!dark)^(!!mask);bitIndex--;if(bitIndex==-1){byteIndex++;bitIndex=7;}}}
        row+=inc;if(row<0||_moduleCount<=row){row-=inc;inc=-inc;break;}}}
    function createBytes(buffer,rsBlocks){var offset=0;var maxDcCount=0,maxEcCount=0;var dcdata=new Array(rsBlocks.length);var ecdata=new Array(rsBlocks.length);for(var r=0;r<rsBlocks.length;r++){var dcCount=rsBlocks[r].dataCount,ecCount=rsBlocks[r].totalCount-dcCount;maxDcCount=Math.max(maxDcCount,dcCount);maxEcCount=Math.max(maxEcCount,ecCount);dcdata[r]=new Array(dcCount);for(var i=0;i<dcdata[r].length;i++)dcdata[r][i]=buffer.getBuffer()[i+offset];offset+=dcCount;var rsPoly=QRUtil.getErrorCorrectPolynomial(ecCount);var rawPoly=qrPolynomial(dcdata[r],rsPoly.getLength()-1);var modPoly=rawPoly.mod(rsPoly);ecdata[r]=new Array(rsPoly.getLength()-1);for(var i=0;i<ecdata[r].length;i++){var modIndex=i+ecdata[r].length-modPoly.getLength();ecdata[r][i]=(modIndex>=0)?modPoly.getAt(modIndex):0;}}
      var totalCodeCount=0;for(var i=0;i<rsBlocks.length;i++)totalCodeCount+=rsBlocks[i].totalCount;var data=[];for(var i=0;i<maxDcCount;i++){for(var r=0;r<rsBlocks.length;r++){if(i<dcdata[r].length)data.push(dcdata[r][i]);}}
      for(var i=0;i<maxEcCount;i++){for(var r=0;r<rsBlocks.length;r++){if(i<ecdata[r].length)data.push(ecdata[r][i]);}}
      return data;}
    function createData(){var buffer=qrBitBuffer();for(var i=0;i<_dataList.length;i++){var data=_dataList[i];buffer.put(4,4);buffer.put(data.getLength(),8);for(var j=0;j<data.getLength();j++)buffer.put(data.getAt(j),8);}var rsBlocks=QRRSBlock.getRSBlocks(_typeNumber||1,_errorCorrectLevel);var totalDataCount=0;for(var i=0;i<rsBlocks.length;i++)totalDataCount+=rsBlocks[i].dataCount;var totalBits=buffer.getLengthInBits();if(totalBits+4<=totalDataCount*8)buffer.put(0,4);while(buffer.getLengthInBits()%8!=0)buffer.put(false,1);while(true){if(buffer.getLengthInBits()>=totalDataCount*8)break;buffer.put(PAD0,8);if(buffer.getLengthInBits()>=totalDataCount*8)break;buffer.put(PAD1,8);}return createBytes(buffer,rsBlocks);}
    function getData(){if(_dataCache==null)_dataCache=createData();return _dataCache;}
    return _this;
  }
  function qr8BitByte(data){var _data=data;return {getLength:function(){return _data.length;},getAt:function(i){return _data.charCodeAt(i);}}}

  var QRUtil=(function(){
    var PATTERN_POSITION_TABLE=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]]; // up to v10
    var GFM256=[1];for(var i=1;i<256;i++)GFM256[i]=GFM256[i-1]<<1^((GFM256[i-1]>>7)&1?0x11d:0);
    function glog(n){for(var i=0;i<256;i++)if(GFM256[i]==n)return i;throw new Error('glog');}
    function gexp(n){while(n<0)n+=255;while(n>=256)n-=255;var x=1;for(var i=0;i<n;i++)x=(x<<1)^((x>>7)&1?0x11d:0);return x;}
    function getBCHDigit(data){var digit=0;while(data!=0){digit++;data>>>=1;}return digit;}
    function getPatternPosition(typeNumber){return PATTERN_POSITION_TABLE[typeNumber]||PATTERN_POSITION_TABLE[PATTERN_POSITION_TABLE.length-1];}
    function getMask(maskPattern,i,j){switch(maskPattern){case 0:return (i+j)%2==0;case 1:return i%2==0;case 2:return j%3==0;case 3:return (i+j)%3==0;case 4:return (Math.floor(i/2)+Math.floor(j/3))%2==0;case 5:return (i*j)%2+(i*j)%3==0;case 6:return ((i*j)%2+(i*j)%3)%2==0;case 7:return ((i+j)%2+(i*j)%3)%2==0;default:throw new Error('bad maskPattern: '+maskPattern);}}
    function getLostPoint(qr){var moduleCount=qr.getModuleCount();var lostPoint=0;for(var row=0;row<moduleCount;row++){for(var col=0;col<moduleCount;col++){var sameCount=0;var dark=qr.isDark(row,col);for(var r=-1;r<=1;r++){if(row+r<0||moduleCount<=row+r)continue;for(var c=-1;c<=1;c++){if(col+c<0||moduleCount<=col+c)continue;if(r==0&&c==0)continue;if(dark==qr.isDark(row+r,col+c))sameCount++;}}
        if(sameCount>5)lostPoint+=(3+sameCount-5);}}
      for(var row=0;row<moduleCount-1;row++){for(var col=0;col<moduleCount-1;col++){var count=0;if(qr.isDark(row,col))count++;if(qr.isDark(row+1,col))count++;if(qr.isDark(row,col+1))count++;if(qr.isDark(row+1,col+1))count++;if(count==0||count==4)lostPoint+=3;}}
      for(var row=0;row<moduleCount;row++){for(var col=0;col<moduleCount-6;col++){if(qr.isDark(row,col)&&!qr.isDark(row,col+1)&&qr.isDark(row,col+2)&&qr.isDark(row,col+3)&&qr.isDark(row,col+4)&&!qr.isDark(row,col+5)&&qr.isDark(row,col+6))lostPoint+=40;}}
      for(var col=0;col<moduleCount;col++){for(var row=0;row<moduleCount-6;row++){if(qr.isDark(row,col)&&!qr.isDark(row+1,col)&&qr.isDark(row+2,col)&&qr.isDark(row+3,col)&&qr.isDark(row+4,col)&&!qr.isDark(row+5,col)&&qr.isDark(row+6,col))lostPoint+=40;}}
      var darkCount=0;for(var r=0;r<moduleCount;r++)for(var c=0;c<moduleCount;c++)if(qr.isDark(r,c))darkCount++;var ratio=Math.abs(100*darkCount/moduleCount/moduleCount-50)/5;lostPoint+=ratio*10;return lostPoint;}
    function getErrorCorrectPolynomial(ecLength){var a=qrPolynomial([1],0);for(var i=0;i<ecLength;i++)a=a.multiply(qrPolynomial([1,gexp(i)],0));return a;}
    return {getPatternPosition:getPatternPosition,getMask:getMask,getLostPoint:getLostPoint,getErrorCorrectPolynomial:getErrorCorrectPolynomial};
  })();

  var QRRSBlock=(function(){
    function RSBlock(totalCount,dataCount){this.totalCount=totalCount;this.dataCount=dataCount;}
    return {getRSBlocks:function(typeNumber,errorCorrectLevel){ // simplified table covering up to v10
      var table={1:{0:[new RSBlock(19,16)],1:[new RSBlock(19,19)],2:[new RSBlock(19,13)],3:[new RSBlock(19,9)]},
                 2:{0:[new RSBlock(34,28)],1:[new RSBlock(34,34)],2:[new RSBlock(34,22)],3:[new RSBlock(34,16)]},
                 3:{0:[new RSBlock(55,44)],1:[new RSBlock(55,55)],2:[new RSBlock(55,34)],3:[new RSBlock(55,26)]},
                 4:{0:[new RSBlock(80,64)],1:[new RSBlock(80,80)],2:[new RSBlock(80,48)],3:[new RSBlock(80,36)]},
                 5:{0:[new RSBlock(108,86)],1:[new RSBlock(108,108)],2:[new RSBlock(108,62)],3:[new RSBlock(108,46)]},
                 6:{0:[new RSBlock(136,108)],1:[new RSBlock(136,136)],2:[new RSBlock(136,76)],3:[new RSBlock(136,60)]},
                 7:{0:[new RSBlock(156,124)],1:[new RSBlock(156,156)],2:[new RSBlock(156,88)],3:[new RSBlock(156,66)]},
                 8:{0:[new RSBlock(194,154)],1:[new RSBlock(194,194)],2:[new RSBlock(194,110)],3:[new RSBlock(194,86)]},
                 9:{0:[new RSBlock(232,182)],1:[new RSBlock(232,232)],2:[new RSBlock(232,132)],3:[new RSBlock(232,100)]},
                 10:{0:[new RSBlock(274,216)],1:[new RSBlock(274,274)],2:[new RSBlock(274,154)],3:[new RSBlock(274,122)]}};
      var v=typeNumber||1; if(!table[v]) v=10; return table[v][_errorCorrectLevel];
    }};
  })();

  function qrPolynomial(num,shift){var _num=num.slice();var _shift=shift;return {getAt:function(i){return _num[i];},getLength:function(){return _num.length;},multiply:function(e){var num=new Array(this.getLength()+e.getLength()-1);for(var i=0;i<this.getLength();i++)for(var j=0;j<e.getLength();j++)num[i+j]^=gexp(glog(this.getAt(i))+glog(e.getAt(j)));return qrPolynomial(num,0);},mod:function(e){if(this.getLength()-e.getLength()<0)return this;var ratio=glog(this.getAt(0))-glog(e.getAt(0));var num=new Array(this.getLength());for(var i=0;i<this.getLength();i++)num[i]=this.getAt(i);for(var i=0;i<e.getLength();i++)num[i]^=gexp(glog(e.getAt(i))+ratio);return qrPolynomial(num,0).mod(e);}};function glog(n){for(var i=0;i<256;i++){if((1<<i)%285==n)return i;}return 0;}function gexp(n){n%=255;var x=1;for(var i=0;i<n;i++)x=(x<<1)^((x>>7)&1?0x11d:0);return x;}}

  function qrBitBuffer(){var _buffer=[];var _length=0;return {getBuffer:function(){return _buffer;},getLengthInBits:function(){return _length;},put:function(num,length){for(var i=0;i<length;i++)_buffer.push((num>>(length-i-1))&1);_length+=length;}}}

  function makeSvgDataUrl(text,size){var q=qrcode(0,'M');q.addData(text);q.make();var count=q.getModuleCount();var scale=Math.max(1,Math.floor(size/count));var dim=count*scale;var parts=[`<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${count} ${count}">`,`<rect width="100%" height="100%" fill="#fff"/>`];for(var r=0;r<count;r++){for(var c=0;c<count;c++){if(q.isDark(r,c))parts.push(`<rect x="${c}" y="${r}" width="1" height="1" fill="#000"/>`);}}parts.push('</svg>');var svg=parts.join('');return 'data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(svg)));}

  global.CJM_QR={ makeSvgDataUrl: makeSvgDataUrl };
})(this);

