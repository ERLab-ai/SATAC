"""Offline parser and source-coordinate identity tests; no real-source claim."""
from pipelines.discover_nasa_power_climate import inspect_csv,compare


def rejects(fn):
    try: fn()
    except ValueError: return
    raise AssertionError("invalid response accepted")


def main():
    header="-BEGIN HEADER-\nNASA POWER synthetic\nT2M synthetic units\n-END HEADER-\nPARAMETER,LAT,LON,JAN,FEB,MAR,APR,MAY,JUN,JUL,AUG,SEP,OCT,NOV,DEC,ANN\n"
    row="T2M,21.0,40.0,"+",".join(["20"]*12+["-999.0"])+"\n"
    raw=(header+row).encode()
    a=inspect_csv(raw,"T2M",(38,20,40,22))
    b=inspect_csv(raw,"T2M",(40,20,42,22))
    assert a["source_rows"]==1 and a["sentinel_minus999_values"]==1
    assert a["rows"][0]["values"]["ANN"]=="-999"
    assert compare(a,b)=={"shared_coordinates":1,"identical_shared_coordinates":1,"different_shared_coordinates":0}
    b["rows"][0]["values"]["JAN"]="21"
    assert compare(a,b)["different_shared_coordinates"]==1
    rejects(lambda:inspect_csv((header+row+row).encode(),"T2M",(38,20,40,22)))
    rejects(lambda:inspect_csv(raw.replace(b"20,20",b"NaN,20",1),"T2M",(38,20,40,22)))
    rejects(lambda:inspect_csv(raw.replace(b"40.0",b"99.0",1),"T2M",(38,20,40,22)))
    rejects(lambda:inspect_csv(raw.replace(b"-END HEADER-",b"broken"),"T2M",(38,20,40,22)))
    rejects(lambda:inspect_csv(raw,"PRECTOTCORR",(38,20,40,22)))
    print("PASS: climatology CSV source metadata, decimal identity, sentinel preservation, duplicate and invalid row rejection, tile comparison")


if __name__=="__main__": main()
