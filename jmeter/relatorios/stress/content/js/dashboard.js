/*
   Licensed to the Apache Software Foundation (ASF) under one or more
   contributor license agreements.  See the NOTICE file distributed with
   this work for additional information regarding copyright ownership.
   The ASF licenses this file to You under the Apache License, Version 2.0
   (the "License"); you may not use this file except in compliance with
   the License.  You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
*/
var showControllersOnly = false;
var seriesFilter = "";
var filtersOnlySampleSeries = true;

/*
 * Add header in statistics table to group metrics by category
 * format
 *
 */
function summaryTableHeader(header) {
    var newRow = header.insertRow(-1);
    newRow.className = "tablesorter-no-sort";
    var cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Requests";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 3;
    cell.innerHTML = "Executions";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 7;
    cell.innerHTML = "Response Times (ms)";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Throughput";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 2;
    cell.innerHTML = "Network (KB/sec)";
    newRow.appendChild(cell);
}

/*
 * Populates the table identified by id parameter with the specified data and
 * format
 *
 */
function createTable(table, info, formatter, defaultSorts, seriesIndex, headerCreator) {
    var tableRef = table[0];

    // Create header and populate it with data.titles array
    var header = tableRef.createTHead();

    // Call callback is available
    if(headerCreator) {
        headerCreator(header);
    }

    var newRow = header.insertRow(-1);
    for (var index = 0; index < info.titles.length; index++) {
        var cell = document.createElement('th');
        cell.innerHTML = info.titles[index];
        newRow.appendChild(cell);
    }

    var tBody;

    // Create overall body if defined
    if(info.overall){
        tBody = document.createElement('tbody');
        tBody.className = "tablesorter-no-sort";
        tableRef.appendChild(tBody);
        var newRow = tBody.insertRow(-1);
        var data = info.overall.data;
        for(var index=0;index < data.length; index++){
            var cell = newRow.insertCell(-1);
            cell.innerHTML = formatter ? formatter(index, data[index]): data[index];
        }
    }

    // Create regular body
    tBody = document.createElement('tbody');
    tableRef.appendChild(tBody);

    var regexp;
    if(seriesFilter) {
        regexp = new RegExp(seriesFilter, 'i');
    }
    // Populate body with data.items array
    for(var index=0; index < info.items.length; index++){
        var item = info.items[index];
        if((!regexp || filtersOnlySampleSeries && !info.supportsControllersDiscrimination || regexp.test(item.data[seriesIndex]))
                &&
                (!showControllersOnly || !info.supportsControllersDiscrimination || item.isController)){
            if(item.data.length > 0) {
                var newRow = tBody.insertRow(-1);
                for(var col=0; col < item.data.length; col++){
                    var cell = newRow.insertCell(-1);
                    cell.innerHTML = formatter ? formatter(col, item.data[col]) : item.data[col];
                }
            }
        }
    }

    // Add support of columns sort
    table.tablesorter({sortList : defaultSorts});
}

$(document).ready(function() {

    // Customize table sorter default options
    $.extend( $.tablesorter.defaults, {
        theme: 'blue',
        cssInfoBlock: "tablesorter-no-sort",
        widthFixed: true,
        widgets: ['zebra']
    });

    var data = {"OkPercent": 85.94153881765924, "KoPercent": 14.058461182340762};
    var dataset = [
        {
            "label" : "FAIL",
            "data" : data.KoPercent,
            "color" : "#FF6347"
        },
        {
            "label" : "PASS",
            "data" : data.OkPercent,
            "color" : "#9ACD32"
        }];
    $.plot($("#flot-requests-summary"), dataset, {
        series : {
            pie : {
                show : true,
                radius : 1,
                label : {
                    show : true,
                    radius : 3 / 4,
                    formatter : function(label, series) {
                        return '<div style="font-size:8pt;text-align:center;padding:2px;color:white;">'
                            + label
                            + '<br/>'
                            + Math.round10(series.percent, -2)
                            + '%</div>';
                    },
                    background : {
                        opacity : 0.5,
                        color : '#000'
                    }
                }
            }
        },
        legend : {
            show : true
        }
    });

    // Creates APDEX table
    createTable($("#apdexTable"), {"supportsControllersDiscrimination": true, "overall": {"data": [0.7065624156067952, 500, 1500, "Total"], "isController": false}, "titles": ["Apdex", "T (Toleration threshold)", "F (Frustration threshold)", "Label"], "items": [{"data": [0.5764069952305246, 500, 1500, "02 Painel inicial"], "isController": false}, {"data": [0.7664155354939274, 500, 1500, "04 Médicos ativos"], "isController": false}, {"data": [0.7423559063474165, 500, 1500, "06 Agenda do dia (RNF03)"], "isController": false}, {"data": [0.7087276550998949, 500, 1500, "05 Horários livres (RNF03)"], "isController": false}, {"data": [0.22, 500, 1500, "01 Login"], "isController": false}, {"data": [0.7671426733564904, 500, 1500, "03 Notificações não lidas"], "isController": false}]}, function(index, item){
        switch(index){
            case 0:
                item = item.toFixed(3);
                break;
            case 1:
            case 2:
                item = formatDuration(item);
                break;
        }
        return item;
    }, [[0, 0]], 3);

    // Create statistics table
    createTable($("#statisticsTable"), {"supportsControllersDiscrimination": true, "overall": {"data": ["Total", 77761, 10932, 14.058461182340762, 1337.7847892902507, 2, 30018, 356.0, 2266.600000000006, 27412.450000000008, 30002.0, 86.63763184605084, 120.51832927503195, 36.41623707373908], "isController": false}, "titles": ["Label", "#Samples", "FAIL", "Error %", "Average", "Min", "Max", "Median", "90th pct", "95th pct", "99th pct", "Transactions/s", "Received", "Sent"], "items": [{"data": ["02 Painel inicial", 15725, 2198, 13.977742448330684, 1742.1804769475316, 6, 30017, 436.0, 1903.3999999999996, 6236.899999999992, 30002.0, 17.564906378211248, 58.85404602138116, 7.153363318290066], "isController": false}, {"data": ["04 Médicos ativos", 15397, 2127, 13.814379424563226, 1019.8005455608252, 4, 30017, 206.0, 681.0, 1084.0999999999985, 30002.0, 17.269981279730626, 22.673439003706477, 7.025232764299021], "isController": false}, {"data": ["06 Agenda do dia (RNF03)", 15077, 1993, 13.218810108111693, 1003.0270610864196, 2, 30018, 235.0, 823.4000000000015, 1203.199999999997, 30001.0, 16.98920272332063, 23.412100127078155, 7.234438859519339], "isController": false}, {"data": ["05 Horários livres (RNF03)", 15216, 2146, 14.103575184016824, 1014.4885646687686, 5, 30017, 266.0, 958.3000000000011, 1349.1499999999996, 30001.0, 17.116187823614176, 9.357057051076906, 7.813902805579522], "isController": false}, {"data": ["01 Login", 800, 274, 34.25, 16153.576250000006, 102, 30017, 15907.5, 30006.0, 30013.0, 30016.0, 1.230205228987326, 1.8984115023035593, 0.217382309725695], "isController": false}, {"data": ["03 Notificações não lidas", 15546, 2194, 14.11295510099061, 1122.338093400233, 3, 30017, 206.0, 703.0, 2158.5999999999985, 30002.0, 17.396753635514177, 5.524784469192549, 7.284785892484459], "isController": false}]}, function(index, item){
        switch(index){
            // Errors pct
            case 3:
                item = item.toFixed(2) + '%';
                break;
            // Mean
            case 4:
            // Mean
            case 7:
            // Median
            case 8:
            // Percentile 1
            case 9:
            // Percentile 2
            case 10:
            // Percentile 3
            case 11:
            // Throughput
            case 12:
            // Kbytes/s
            case 13:
            // Sent Kbytes/s
                item = item.toFixed(2);
                break;
        }
        return item;
    }, [[0, 0]], 0, summaryTableHeader);

    // Create error table
    createTable($("#errorsTable"), {"supportsControllersDiscrimination": false, "titles": ["Type of error", "Number of errors", "% in errors", "% in all samples"], "items": [{"data": ["401/Unauthorized", 9472, 86.64471276984999, 12.180913311300008], "isController": false}, {"data": ["404/Not Found", 131, 1.1983168679107208, 0.1684649117166703], "isController": false}, {"data": ["Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 1329, 12.156970362239298, 1.7090829593240828], "isController": false}]}, function(index, item){
        switch(index){
            case 2:
            case 3:
                item = item.toFixed(2) + '%';
                break;
        }
        return item;
    }, [[1, 1]]);

        // Create top5 errors by sampler
    createTable($("#top5ErrorsBySamplerTable"), {"supportsControllersDiscrimination": false, "overall": {"data": ["Total", 77761, 10932, "401/Unauthorized", 9472, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 1329, "404/Not Found", 131, "", "", "", ""], "isController": false}, "titles": ["Sample", "#Samples", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors"], "items": [{"data": ["02 Painel inicial", 15725, 2198, "401/Unauthorized", 1920, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 278, "", "", "", "", "", ""], "isController": false}, {"data": ["04 Médicos ativos", 15397, 2127, "401/Unauthorized", 1935, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 192, "", "", "", "", "", ""], "isController": false}, {"data": ["06 Agenda do dia (RNF03)", 15077, 1993, "401/Unauthorized", 1819, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 174, "", "", "", "", "", ""], "isController": false}, {"data": ["05 Horários livres (RNF03)", 15216, 2146, "401/Unauthorized", 1855, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 160, "404/Not Found", 131, "", "", "", ""], "isController": false}, {"data": ["01 Login", 800, 274, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 274, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["03 Notificações não lidas", 15546, 2194, "401/Unauthorized", 1943, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 251, "", "", "", "", "", ""], "isController": false}]}, function(index, item){
        return item;
    }, [[0, 0]], 0);

});
